import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionLevel, PermissionSection, Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { PermissionsService } from '../../modules/permission-profiles/permissions.service';
import { ROLES_KEY, SECTION_KEY } from '../decorators';
import type { SectionRequirement } from '../permissions';
import { AccessGuard } from './access.guard';

type Profile = {
  isActive: boolean;
  permissions: { section: PermissionSection; level: PermissionLevel }[];
} | null;

interface Case {
  roles?: Role[];
  section?: SectionRequirement;
  role?: Role;
  profile?: Profile;
}

function setup({ roles, section, role, profile = null }: Case) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({ permissionProfile: profile }),
    },
  };
  const metadata: Record<string, unknown> = {
    [ROLES_KEY]: roles,
    [SECTION_KEY]: section,
  };
  const reflector = {
    getAllAndOverride: (key: string) => metadata[key],
  } as unknown as Reflector;
  const guard = new AccessGuard(
    reflector,
    new PermissionsService(prisma as unknown as PrismaService),
  );
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({
        user: role && { id: 9, username: 'someone', role },
      }),
    }),
  } as unknown as ExecutionContext;
  return { run: () => guard.canActivate(context), prisma };
}

const profile = (
  levels: Partial<Record<PermissionSection, PermissionLevel>>,
  isActive = true,
): Profile => ({
  isActive,
  permissions: Object.entries(levels).map(([section, level]) => ({
    section: section as PermissionSection,
    level,
  })),
});

const read = (section: PermissionSection): SectionRequirement => ({
  section,
  level: 'READ',
});
const full = (section: PermissionSection): SectionRequirement => ({
  section,
  level: 'FULL',
});

describe('AccessGuard', () => {
  describe('roles', () => {
    it('allows routes without restrictions', async () => {
      await expect(setup({ role: Role.EMPLOYEE }).run()).resolves.toBe(true);
    });

    it('allows a listed role', async () => {
      await expect(
        setup({ roles: [Role.ADMIN], role: Role.ADMIN }).run(),
      ).resolves.toBe(true);
    });

    it('allows MASTER even when it is not listed', async () => {
      await expect(
        setup({ roles: [Role.EMPLOYEE], role: Role.MASTER }).run(),
      ).resolves.toBe(true);
      await expect(setup({ roles: [], role: Role.MASTER }).run()).resolves.toBe(
        true,
      );
    });

    it('rejects a role that is not listed, whatever its profile', async () => {
      const { run } = setup({
        roles: [Role.ADMIN],
        role: Role.EMPLOYEE,
        profile: profile({ USERS: 'FULL' }),
      });
      await expect(run()).rejects.toThrow(ForbiddenException);
    });

    it('rejects a request without a user', async () => {
      await expect(setup({ roles: [Role.ADMIN] }).run()).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        setup({ section: read(PermissionSection.PRODUCTS) }).run(),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe.each([Role.MASTER, Role.ADMIN])('sections for %s', (role) => {
    it.each(Object.values(PermissionSection))(
      'allows FULL in %s without reading a profile',
      async (section) => {
        const { run, prisma } = setup({ role, section: full(section) });
        await expect(run()).resolves.toBe(true);
        expect(prisma.user.findUnique).not.toHaveBeenCalled();
      },
    );
  });

  describe('sections for EMPLOYEE', () => {
    it.each([
      ['NONE', 'READ', false],
      ['NONE', 'FULL', false],
      ['READ', 'READ', true],
      ['READ', 'FULL', false],
      ['FULL', 'READ', true],
      ['FULL', 'FULL', true],
    ] as const)(
      'with %s, a route that needs %s passes: %s',
      async (granted, required, passes) => {
        const { run } = setup({
          role: Role.EMPLOYEE,
          section: { section: PermissionSection.PRODUCTS, level: required },
          profile: profile({ PRODUCTS: granted, USERS: 'FULL' }),
        });
        if (passes) {
          await expect(run()).resolves.toBe(true);
        } else {
          await expect(run()).rejects.toThrow(ForbiddenException);
        }
      },
    );

    it('reads the profile of the user from the database on each request', async () => {
      const { run, prisma } = setup({
        role: Role.EMPLOYEE,
        section: read(PermissionSection.TAGS),
        profile: profile({ TAGS: 'READ' }),
      });
      await run();
      prisma.user.findUnique.mockResolvedValue({
        permissionProfile: profile({ TAGS: 'NONE' }),
      });
      await expect(run()).rejects.toThrow(ForbiddenException);
      expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 9 } }),
      );
    });

    it('treats a section without a row as NONE', async () => {
      const { run } = setup({
        role: Role.EMPLOYEE,
        section: read(PermissionSection.SECTORS),
        profile: profile({ PRODUCTS: 'FULL' }),
      });
      await expect(run()).rejects.toThrow(ForbiddenException);
    });

    it('treats an inactive profile as NONE everywhere', async () => {
      const { run } = setup({
        role: Role.EMPLOYEE,
        section: read(PermissionSection.SELECTOR),
        profile: profile({ SELECTOR: 'FULL' }, false),
      });
      await expect(run()).rejects.toThrow(ForbiddenException);
    });

    it('treats a missing profile as NONE everywhere', async () => {
      const { run } = setup({
        role: Role.EMPLOYEE,
        section: read(PermissionSection.SELECTOR),
        profile: null,
      });
      await expect(run()).rejects.toThrow(ForbiddenException);
    });

    it('needs both the role and the section when a route has both', async () => {
      const { run } = setup({
        roles: [Role.EMPLOYEE],
        role: Role.EMPLOYEE,
        section: full(PermissionSection.USERS),
        profile: profile({ USERS: 'READ' }),
      });
      await expect(run()).rejects.toThrow(ForbiddenException);
    });
  });
});

describe('PermissionsService.effective', () => {
  const service = (permissionProfile: Profile) =>
    new PermissionsService({
      user: { findUnique: jest.fn().mockResolvedValue({ permissionProfile }) },
    } as unknown as PrismaService);
  const user = (role: Role) => ({ id: 9, username: 'someone', role });

  it.each([Role.MASTER, Role.ADMIN])(
    'gives %s FULL everywhere',
    async (role) => {
      const levels = await service(null).effective(user(role));
      expect(Object.keys(levels)).toEqual(Object.values(PermissionSection));
      expect(new Set(Object.values(levels))).toEqual(new Set(['FULL']));
    },
  );

  it('maps the active profile of an EMPLOYEE and fills NONE', async () => {
    const levels = await service(
      profile({ PRODUCTS: 'FULL', SELECTOR: 'READ' }),
    ).effective(user(Role.EMPLOYEE));
    expect(levels).toEqual({
      SELECTOR: 'READ',
      PRODUCTS: 'FULL',
      SECTORS: 'NONE',
      CATEGORIES: 'NONE',
      ATTRIBUTES: 'NONE',
      TAGS: 'NONE',
      USERS: 'NONE',
    });
  });

  it('gives NONE everywhere with an inactive or missing profile', async () => {
    for (const permissionProfile of [
      profile({ PRODUCTS: 'FULL' }, false),
      null,
    ]) {
      const levels = await service(permissionProfile).effective(
        user(Role.EMPLOYEE),
      );
      expect(new Set(Object.values(levels))).toEqual(new Set(['NONE']));
    }
  });
});
