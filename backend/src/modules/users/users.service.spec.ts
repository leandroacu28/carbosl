import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import {
  type PermissionMap,
  uniformPermissions,
} from '../../common/permissions';
import type { PrismaService } from '../../prisma/prisma.service';
import type { PasswordService } from '../auth/password.service';
import type { PermissionsService } from '../permission-profiles/permissions.service';
import type { CreateUserDto } from './dto/create-user.dto';
import { UsersService } from './users.service';

const actors: Record<Role, AuthUser> = {
  MASTER: { id: 1, username: 'master', role: Role.MASTER },
  ADMIN: { id: 2, username: 'admin', role: Role.ADMIN },
  EMPLOYEE: { id: 3, username: 'employee', role: Role.EMPLOYEE },
};

interface Target {
  username: string;
  role: Role;
  isActive: boolean;
  permissionProfileId: number | null;
}

const PROFILE = 10;

type Levels = Partial<PermissionMap>;
const rows = (levels: Levels) =>
  Object.entries(levels).map(([section, level]) => ({ section, level }));

function setup(target: Target | null = null) {
  const prisma = {
    $transaction: jest.fn(),
    /** The locked profile row (SELECT ... FOR UPDATE). */
    $queryRaw: jest.fn().mockResolvedValue([{ isActive: 1 }]),
    profilePermission: {
      /** Levels of every profile read: none unless a test says otherwise. */
      findMany: jest.fn().mockResolvedValue([]),
    },
    permissionProfile: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue(target),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 50 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  // Runs the callback on the same mock, like an interactive transaction.
  prisma.$transaction.mockImplementation(
    (write: (tx: typeof prisma) => unknown) => write(prisma),
  );
  const passwords = { hash: jest.fn().mockResolvedValue('hashed') };
  /** Levels of an EMPLOYEE actor. */
  const permissions = {
    effective: jest.fn().mockResolvedValue(uniformPermissions('FULL')),
  };
  const service = new UsersService(
    prisma as unknown as PrismaService,
    passwords as unknown as PasswordService,
    permissions as unknown as PermissionsService,
  );
  return { service, prisma, passwords, permissions };
}

const existing = (role: Role, isActive = true): Target => ({
  username: 'someone',
  role,
  isActive,
  permissionProfileId: role === Role.EMPLOYEE ? PROFILE : null,
});
const dto = (role: Role): CreateUserDto => ({
  firstName: 'Ana',
  lastName: 'Pérez',
  dni: '30123456',
  username: 'ana',
  password: 'password-1',
  role,
  ...(role === Role.EMPLOYEE && { permissionProfileId: PROFILE }),
});
const duplicate = (target: unknown) =>
  new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target },
  });

describe('UsersService.create', () => {
  it.each([
    [Role.MASTER, Role.ADMIN],
    [Role.MASTER, Role.EMPLOYEE],
    [Role.ADMIN, Role.EMPLOYEE],
    [Role.EMPLOYEE, Role.EMPLOYEE],
  ])('lets %s create %s and records the creator', async (actor, role) => {
    const { service, prisma } = setup();
    await service.create(actors[actor], dto(role));
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          firstName: 'Ana',
          lastName: 'Pérez',
          dni: '30123456',
          username: 'ana',
          passwordHash: 'hashed',
          role,
          permissionProfileId: role === Role.EMPLOYEE ? PROFILE : null,
          isActive: true,
          creatorUserId: actors[actor].id,
        },
      }),
    );
  });

  it.each([
    [Role.MASTER, Role.MASTER],
    [Role.ADMIN, Role.MASTER],
    [Role.ADMIN, Role.ADMIN],
    [Role.EMPLOYEE, Role.ADMIN],
    [Role.EMPLOYEE, Role.MASTER],
  ])('forbids %s to create %s', async (actor, role) => {
    const { service, prisma } = setup();
    await expect(service.create(actors[actor], dto(role))).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([
    ['User_dni_key', 'dni'],
    ['User.User_username_key', 'username'],
    [['dni'], 'dni'],
    [['username'], 'username'],
  ])('maps a duplicate on %j to the field %s', async (target, field) => {
    const { service, prisma } = setup();
    prisma.user.create.mockRejectedValue(duplicate(target));
    const error = await service
      .create(actors.MASTER, dto(Role.ADMIN))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ field });
  });

  it.each([
    duplicate('PRIMARY'),
    duplicate(undefined),
    new Error('connection lost'),
  ])('does not disguise other errors', async (failure) => {
    const { service, prisma } = setup();
    prisma.user.create.mockRejectedValue(failure);
    await expect(service.create(actors.MASTER, dto(Role.ADMIN))).rejects.toBe(
      failure,
    );
  });
});

describe('UsersService.create with permission profiles', () => {
  it('requires a profile for EMPLOYEE', async () => {
    const { service, prisma } = setup();
    for (const permissionProfileId of [undefined, null]) {
      await expect(
        service.create(actors.ADMIN, {
          ...dto(Role.EMPLOYEE),
          permissionProfileId,
        }),
      ).rejects.toThrow(BadRequestException);
    }
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([[[]], [[{ isActive: 0 }]]])(
    'rejects a missing or inactive profile (%j)',
    async (profile) => {
      const { service, prisma } = setup();
      prisma.$queryRaw.mockResolvedValue(profile);
      const error = await service
        .create(actors.ADMIN, dto(Role.EMPLOYEE))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        field: 'permissionProfileId',
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
    },
  );

  it('rejects a profile for ADMIN', async () => {
    const { service, prisma } = setup();
    await expect(
      service.create(actors.MASTER, {
        ...dto(Role.ADMIN),
        permissionProfileId: PROFILE,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});

describe('UsersService.update', () => {
  it.each([
    [Role.MASTER, Role.EMPLOYEE, Role.ADMIN],
    [Role.ADMIN, Role.EMPLOYEE, Role.EMPLOYEE],
    [Role.EMPLOYEE, Role.EMPLOYEE, Role.EMPLOYEE],
  ])('lets %s change %s to %s', async (actor, from, to) => {
    const { service, prisma } = setup(existing(from));
    await service.update(actors[actor], 50, { role: to, isActive: false });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: 50,
        role: from,
        permissionProfileId: existing(from).permissionProfileId,
      },
      data: expect.objectContaining({
        role: to,
        isActive: false,
        updaterUserId: actors[actor].id,
      }) as object,
    });
  });

  it.each([
    [Role.MASTER, Role.MASTER, { firstName: 'X' }],
    [Role.MASTER, Role.EMPLOYEE, { role: Role.MASTER }],
    [Role.ADMIN, Role.MASTER, { firstName: 'X' }],
    [Role.ADMIN, Role.ADMIN, { password: 'password-1' }],
    [Role.ADMIN, Role.ADMIN, {}],
    [Role.ADMIN, Role.EMPLOYEE, { role: Role.ADMIN }],
    [Role.ADMIN, Role.EMPLOYEE, { role: Role.MASTER }],
    [Role.EMPLOYEE, Role.MASTER, { firstName: 'X' }],
    [Role.EMPLOYEE, Role.ADMIN, { firstName: 'X' }],
    [Role.EMPLOYEE, Role.EMPLOYEE, { role: Role.ADMIN }],
  ])('forbids %s to edit %s with %j', async (actor, role, changes) => {
    const { service, prisma } = setup(existing(role));
    await expect(service.update(actors[actor], 50, changes)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  describe.each([Role.MASTER, Role.ADMIN, Role.EMPLOYEE])(
    'own account (%s)',
    (role) => {
      const actor = actors[role];
      const self = { ...existing(role), username: actor.username };

      it('allows personal data and password, and reports the new hash', async () => {
        const { service, prisma } = setup(self);
        const result = await service.update(actor, actor.id, {
          firstName: 'Nuevo',
          password: 'password-2',
        });
        expect(result.passwordHash).toBe('hashed');
        expect(prisma.user.updateMany).toHaveBeenCalledWith({
          where: {
            id: actor.id,
            role,
            permissionProfileId: self.permissionProfileId,
          },
          data: expect.objectContaining({
            firstName: 'Nuevo',
            passwordHash: 'hashed',
            updaterUserId: actor.id,
          }) as object,
        });
      });

      it('accepts locked fields with their current values but never writes them', async () => {
        const { service, prisma } = setup(self);
        await service.update(actor, actor.id, { ...self, lastName: 'Nuevo' });
        const [{ data }] = prisma.user.updateMany.mock.calls[0] as [
          { data: object },
        ];
        expect(data).not.toHaveProperty('role');
        expect(data).not.toHaveProperty('isActive');
        expect(data).not.toHaveProperty('username');
        expect(data).not.toHaveProperty('permissionProfileId');
      });

      it.each([
        { role: role === Role.EMPLOYEE ? Role.ADMIN : Role.EMPLOYEE },
        { isActive: false },
        { username: 'other' },
        { permissionProfileId: 99 },
      ])('rejects %j', async (changes) => {
        const { service, prisma } = setup(self);
        await expect(service.update(actor, actor.id, changes)).rejects.toThrow(
          ForbiddenException,
        );
        expect(prisma.user.updateMany).not.toHaveBeenCalled();
      });
    },
  );

  it('keeps the password when it is omitted', async () => {
    const { service, prisma, passwords } = setup(existing(Role.EMPLOYEE));
    const result = await service.update(actors.ADMIN, 50, { dni: '1234567' });
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(result.passwordHash).toBeUndefined();
    const [{ data }] = prisma.user.updateMany.mock.calls[0] as [
      { data: { passwordHash?: string } },
    ];
    expect(data.passwordHash).toBeUndefined();
  });

  it('does not record an edit without changes', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    await service.update(actors.ADMIN, 50, {});
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('reports a conflict when the role changed concurrently', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.update(actors.ADMIN, 50, { password: 'password-1' }),
    ).rejects.toThrow(ConflictException);
  });

  it('maps duplicates', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    prisma.user.updateMany.mockRejectedValue(duplicate('User_username_key'));
    await expect(
      service.update(actors.ADMIN, 50, { username: 'taken' }),
    ).rejects.toThrow('nombre de usuario');
  });

  it('answers 404 for unknown and out-of-range ids', async () => {
    const { service, prisma } = setup();
    for (const id of [50, 0, -1, 2 ** 31]) {
      await expect(
        service.update(actors.MASTER, id, { firstName: 'X' }),
      ).rejects.toThrow(NotFoundException);
      await expect(service.get(actors.MASTER, id)).rejects.toThrow(
        NotFoundException,
      );
    }
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
  });
});

describe('UsersService.update with permission profiles', () => {
  const written = (prisma: ReturnType<typeof setup>['prisma']) =>
    (prisma.user.updateMany.mock.calls[0] as [{ data: object }])[0].data;

  it('clears the profile when promoting an EMPLOYEE', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    await service.update(actors.MASTER, 50, { role: Role.ADMIN });
    expect(written(prisma)).toMatchObject({
      role: Role.ADMIN,
      permissionProfileId: null,
    });
  });

  it('rejects a profile for a promoted user', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    await expect(
      service.update(actors.MASTER, 50, {
        role: Role.ADMIN,
        permissionProfileId: PROFILE,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('requires an active profile to demote to EMPLOYEE', async () => {
    const { service, prisma } = setup(existing(Role.ADMIN));
    await expect(
      service.update(actors.MASTER, 50, { role: Role.EMPLOYEE }),
    ).rejects.toThrow(BadRequestException);
    prisma.$queryRaw.mockResolvedValue([{ isActive: 0 }]);
    await expect(
      service.update(actors.MASTER, 50, {
        role: Role.EMPLOYEE,
        permissionProfileId: 11,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('assigns another active profile', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    await service.update(actors.ADMIN, 50, { permissionProfileId: 11 });
    // Locked inside the transaction of the write, so it cannot be
    // deactivated in between.
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'ReadCommitted',
    });
    const [query, id] = prisma.$queryRaw.mock.calls[0] as [string[], number];
    expect(query.join('?')).toMatch(/FOR UPDATE/);
    expect(id).toBe(11);
    expect(written(prisma)).toMatchObject({ permissionProfileId: 11 });
  });

  it('keeps the current profile on other edits without checking it', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE));
    prisma.$queryRaw.mockResolvedValue([{ isActive: 0 }]);
    await service.update(actors.ADMIN, 50, {
      firstName: 'X',
      permissionProfileId: PROFILE,
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(written(prisma)).toMatchObject({ permissionProfileId: PROFILE });
  });

  it('checks the profile when reactivating an EMPLOYEE', async () => {
    const { service, prisma } = setup(existing(Role.EMPLOYEE, false));
    prisma.$queryRaw.mockResolvedValue([{ isActive: 0 }]);
    await expect(
      service.update(actors.ADMIN, 50, { isActive: true }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});

describe('UsersService with an EMPLOYEE actor', () => {
  const employee = actors.EMPLOYEE;
  const STRONG = 20;
  /** Levels of the actor, and of the profiles 10 (target) and 20. */
  const setupLevels = (
    actor: Levels,
    byProfile: Record<number, Levels>,
    target: Target | null = existing(Role.EMPLOYEE),
  ) => {
    const context = setup(target);
    context.permissions.effective.mockResolvedValue({
      ...uniformPermissions('NONE'),
      ...actor,
    });
    context.prisma.profilePermission.findMany.mockImplementation(
      ({ where }: { where: { profileId: number } }) =>
        Promise.resolve(rows(byProfile[where.profileId] ?? {})),
    );
    return context;
  };
  const manager: Levels = { USERS: 'FULL', PRODUCTS: 'READ' };

  it('resets the password of a dominated peer', async () => {
    const { service, prisma, permissions } = setupLevels(manager, {
      [PROFILE]: { PRODUCTS: 'READ', USERS: 'READ' },
    });
    await service.update(employee, 50, { password: 'password-2' });
    expect(permissions.effective).toHaveBeenCalledWith(employee);
    expect(prisma.user.updateMany).toHaveBeenCalled();
  });

  it.each([
    [{ password: 'password-2' }],
    [{ firstName: 'X' }],
    [{ isActive: false }],
  ])('forbids %j on a stronger peer', async (changes) => {
    const { service, prisma } = setupLevels(manager, {
      [PROFILE]: { PRODUCTS: 'FULL' },
    });
    await expect(service.update(employee, 50, changes)).rejects.toThrow(
      'más permisos que los suyos',
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('forbids assigning a stronger profile on update', async () => {
    const { service, prisma } = setupLevels(manager, {
      [PROFILE]: {},
      [STRONG]: { TAGS: 'READ' },
    });
    await expect(
      service.update(employee, 50, { permissionProfileId: STRONG }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('attaches the refused profile to its field', async () => {
    const { service } = setupLevels(manager, {
      [PROFILE]: {},
      [STRONG]: { TAGS: 'READ' },
    });
    const error: unknown = await service
      .update(employee, 50, { permissionProfileId: STRONG })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      message:
        'No puede asignar un perfil de permisos con más permisos que los suyos.',
      field: 'permissionProfileId',
    });
  });

  it('keeps the refusal on a stronger peer without a field', async () => {
    const { service } = setupLevels(manager, {
      [PROFILE]: { PRODUCTS: 'FULL' },
    });
    const error: unknown = await service
      .update(employee, 50, { firstName: 'X' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).not.toHaveProperty(
      'field',
    );
  });

  it('forbids creating an employee with a stronger profile', async () => {
    const { service, prisma } = setupLevels(manager, {
      [PROFILE]: { ...manager, USERS: 'FULL', SELECTOR: 'READ' },
    });
    await expect(service.create(employee, dto(Role.EMPLOYEE))).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('creates and assigns dominated profiles, equal ones included', async () => {
    const { service, prisma } = setupLevels(manager, {
      [PROFILE]: manager,
      [STRONG]: { PRODUCTS: 'READ' },
    });
    await service.create(employee, dto(Role.EMPLOYEE));
    await service.update(employee, 50, { permissionProfileId: STRONG });
    expect(prisma.user.create).toHaveBeenCalled();
    expect(prisma.user.updateMany).toHaveBeenCalled();
  });

  it('does not limit MASTER or ADMIN by levels', async () => {
    const { service, prisma, permissions } = setupLevels(
      {},
      {
        [PROFILE]: uniformPermissions('FULL'),
      },
    );
    await service.update(actors.ADMIN, 50, { password: 'password-2' });
    expect(permissions.effective).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).toHaveBeenCalled();
  });

  it('only lists EMPLOYEE users', async () => {
    const { service, prisma } = setup();
    await service.list(employee, { page: 1, pageSize: 20 });
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ role: Role.EMPLOYEE }) as object,
      }),
    );
    await expect(
      service.list(employee, { page: 1, pageSize: 20, role: Role.ADMIN }),
    ).resolves.toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
  });

  it.each([Role.MASTER, Role.ADMIN])(
    'answers 404 for a %s user',
    async (role) => {
      const { service, prisma } = setup();
      prisma.user.findUnique.mockResolvedValue({ id: 1, role });
      await expect(service.get(employee, 1)).rejects.toThrow(NotFoundException);
      prisma.user.findUnique.mockResolvedValue({ id: 1, role: Role.EMPLOYEE });
      await expect(service.get(employee, 1)).resolves.toMatchObject({ id: 1 });
    },
  );
});

describe('UsersService.get', () => {
  it('names the creator and the updater without the password hash', async () => {
    const { service, prisma } = setup();
    const user = { id: 50, username: 'ana' };
    prisma.user.findUnique.mockResolvedValue(user);
    await expect(service.get(actors.ADMIN, 50)).resolves.toBe(user);
    const [args] = prisma.user.findUnique.mock.calls[0] as [
      { where: object; select: Record<string, unknown> },
    ];
    expect(args.where).toEqual({ id: 50 });
    const auditUser = {
      select: { id: true, firstName: true, lastName: true, username: true },
    };
    expect(args.select.creator).toEqual(auditUser);
    expect(args.select.updater).toEqual(auditUser);
    expect(args.select).not.toHaveProperty('passwordHash');
  });
});

describe('UsersService.list', () => {
  it('paginates with a stable order and without the password hash', async () => {
    const { service, prisma } = setup();
    prisma.user.count.mockResolvedValue(41);
    await expect(
      service.list(actors.MASTER, { page: 3, pageSize: 20 }),
    ).resolves.toEqual({
      items: [],
      total: 41,
      page: 3,
      pageSize: 20,
    });
    const [args] = prisma.user.findMany.mock.calls[0] as [
      { select: object; where: object },
    ];
    expect(args).toMatchObject({
      where: { AND: [] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: 40,
      take: 20,
    });
    expect(args.select).not.toHaveProperty('passwordHash');
  });

  it('combines the role with the search in the page and the total', async () => {
    const { service, prisma } = setup();
    await service.list(actors.MASTER, {
      page: 1,
      pageSize: 20,
      search: 'ana',
      role: Role.ADMIN,
    });
    const where = { AND: [expect.any(Object)], role: Role.ADMIN };
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });

  it('matches every term, ignores DNI dots and escapes wildcards', async () => {
    const { service, prisma } = setup();
    await service.list(actors.MASTER, {
      page: 1,
      pageSize: 20,
      search: 'a_b  30.123',
    });
    const where = {
      AND: [
        {
          OR: [
            { firstName: { contains: 'a\\_b' } },
            { lastName: { contains: 'a\\_b' } },
            { username: { contains: 'a\\_b' } },
          ],
        },
        {
          OR: [
            { firstName: { contains: '30.123' } },
            { lastName: { contains: '30.123' } },
            { username: { contains: '30.123' } },
            { dni: { contains: '30123' } },
          ],
        },
      ],
    };
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });
});

describe('UsersService.assignableProfiles', () => {
  const profile = (id: number, name: string, levels: Levels) => ({
    id,
    name,
    permissions: rows(levels),
  });
  const stored = [
    profile(1, 'Consulta', { PRODUCTS: 'READ' }),
    profile(2, 'Igual', { PRODUCTS: 'READ', USERS: 'FULL' }),
    profile(3, 'Más fuerte', { PRODUCTS: 'FULL' }),
    profile(4, 'Otra sección', { TAGS: 'READ' }),
  ];

  it.each([Role.MASTER, Role.ADMIN])(
    'gives %s every active profile, by name',
    async (role) => {
      const { service, prisma, permissions } = setup();
      prisma.permissionProfile.findMany.mockResolvedValue(stored);
      await expect(service.assignableProfiles(actors[role])).resolves.toEqual(
        stored.map(({ id, name }) => ({ id, name })),
      );
      expect(prisma.permissionProfile.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { isActive: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        }),
      );
      expect(permissions.effective).not.toHaveBeenCalled();
    },
  );

  it('gives an EMPLOYEE only the profiles its own levels dominate', async () => {
    const { service, prisma, permissions } = setup();
    permissions.effective.mockResolvedValue({
      ...uniformPermissions('NONE'),
      PRODUCTS: 'READ',
      USERS: 'FULL',
    });
    prisma.permissionProfile.findMany.mockResolvedValue(stored);
    await expect(service.assignableProfiles(actors.EMPLOYEE)).resolves.toEqual([
      { id: 1, name: 'Consulta' },
      { id: 2, name: 'Igual' },
    ]);
    expect(permissions.effective).toHaveBeenCalledWith(actors.EMPLOYEE);
  });
});
