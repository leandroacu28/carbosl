import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import type { PasswordService } from '../auth/password.service';
import type { CreateUserDto } from './dto/create-user.dto';
import { UsersService } from './users.service';

const actors: Record<Role, AuthUser> = {
  MASTER: { id: 1, username: 'master', role: Role.MASTER },
  ADMIN: { id: 2, username: 'admin', role: Role.ADMIN },
  EMPLOYEE: { id: 3, username: 'employee', role: Role.EMPLOYEE },
};

function setup(target: { username: string; role: Role; isActive: boolean } | null = null) {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(target),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 50 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const passwords = { hash: jest.fn().mockResolvedValue('hashed') };
  const service = new UsersService(
    prisma as unknown as PrismaService,
    passwords as unknown as PasswordService,
  );
  return { service, prisma, passwords };
}

const existing = (role: Role) => ({ username: 'someone', role, isActive: true });
const dto = (role: Role): CreateUserDto => ({
  firstName: 'Ana',
  lastName: 'Pérez',
  dni: '30123456',
  username: 'ana',
  password: 'password-1',
  role,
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
    [Role.EMPLOYEE, Role.EMPLOYEE],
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
    await expect(
      service.create(actors.MASTER, dto(Role.ADMIN)),
    ).rejects.toBe(failure);
  });
});

describe('UsersService.update', () => {
  it.each([
    [Role.MASTER, Role.ADMIN, Role.EMPLOYEE],
    [Role.MASTER, Role.EMPLOYEE, Role.ADMIN],
    [Role.ADMIN, Role.EMPLOYEE, Role.EMPLOYEE],
  ])('lets %s change %s to %s', async (actor, from, to) => {
    const { service, prisma } = setup(existing(from));
    await service.update(actors[actor], 50, { role: to, isActive: false });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 50, role: from },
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
    [Role.EMPLOYEE, Role.EMPLOYEE, { firstName: 'X' }],
  ])('forbids %s to edit %s with %j', async (actor, role, changes) => {
    const { service, prisma } = setup(existing(role));
    await expect(service.update(actors[actor], 50, changes)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  describe.each([Role.MASTER, Role.ADMIN])('own account (%s)', (role) => {
    const actor = actors[role];
    const self = { username: actor.username, role, isActive: true };

    it('allows personal data and password, and reports the new hash', async () => {
      const { service, prisma } = setup(self);
      const result = await service.update(actor, actor.id, {
        firstName: 'Nuevo',
        password: 'password-2',
      });
      expect(result.passwordHash).toBe('hashed');
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: actor.id, role },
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
    });

    it.each([
      { role: Role.EMPLOYEE },
      { isActive: false },
      { username: 'other' },
    ])('rejects %j', async (changes) => {
      const { service, prisma } = setup(self);
      await expect(service.update(actor, actor.id, changes)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });
  });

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
      await expect(service.get(id)).rejects.toThrow(NotFoundException);
    }
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
  });
});

describe('UsersService.get', () => {
  it('names the creator and the updater without the password hash', async () => {
    const { service, prisma } = setup();
    const user = { id: 50, username: 'ana' };
    prisma.user.findUnique.mockResolvedValue(user);
    await expect(service.get(50)).resolves.toBe(user);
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
    await expect(service.list({ page: 3, pageSize: 20 })).resolves.toEqual({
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
    await service.list({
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
    await service.list({ page: 1, pageSize: 20, search: 'a_b  30.123' });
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
