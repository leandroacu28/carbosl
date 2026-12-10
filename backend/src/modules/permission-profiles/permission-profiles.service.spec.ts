import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PermissionMap } from '../../common/permissions';
import type { PrismaService } from '../../prisma/prisma.service';
import { PermissionProfilesService } from './permission-profiles.service';

const actor: AuthUser = { id: 2, username: 'admin', role: Role.ADMIN };

const MATRIX: PermissionMap = {
  SELECTOR: 'READ',
  PRODUCTS: 'FULL',
  SECTORS: 'READ',
  CATEGORIES: 'READ',
  ATTRIBUTES: 'NONE',
  TAGS: 'READ',
  USERS: 'NONE',
};

const stored = {
  id: 5,
  name: 'Ventas',
  isActive: true,
  permissions: [
    { section: 'PRODUCTS', level: 'FULL' },
    { section: 'SELECTOR', level: 'READ' },
  ],
};

function setup(current: object | null = stored) {
  const prisma = {
    permissionProfile: {
      findUnique: jest.fn().mockResolvedValue(current),
      findMany: jest.fn().mockResolvedValue([stored]),
      count: jest.fn().mockResolvedValue(1),
      create: jest.fn().mockResolvedValue(stored),
      update: jest.fn().mockResolvedValue(stored),
    },
    user: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ isActive: 1 }]),
  };
  // Runs the callback on the same mock, like an interactive transaction.
  prisma.$transaction.mockImplementation(
    (write: (tx: typeof prisma) => unknown) => write(prisma),
  );
  const service = new PermissionProfilesService(
    prisma as unknown as PrismaService,
  );
  return { service, prisma };
}

const known = (code: string) =>
  new Prisma.PrismaClientKnownRequestError(code, {
    code,
    clientVersion: 'test',
    meta: { target: 'PermissionProfile_name_key' },
  });

const expectedMap = {
  SELECTOR: 'READ',
  PRODUCTS: 'FULL',
  SECTORS: 'NONE',
  CATEGORIES: 'NONE',
  ATTRIBUTES: 'NONE',
  TAGS: 'NONE',
  USERS: 'NONE',
};

describe('PermissionProfilesService.create', () => {
  it('stores one row per section and records the creator', async () => {
    const { service, prisma } = setup();
    const result = await service.create(actor, {
      name: 'Ventas',
      permissions: MATRIX,
    });
    const [args] = prisma.permissionProfile.create.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(args.data).toEqual({
      name: 'Ventas',
      isActive: true,
      creatorUserId: 2,
      permissions: {
        create: Object.entries(MATRIX).map(([section, level]) => ({
          section,
          level,
        })),
      },
    });
    expect(result.permissions).toEqual(expectedMap);
  });

  it('keeps an explicit inactive state', async () => {
    const { service, prisma } = setup();
    await service.create(actor, {
      name: 'Ventas',
      isActive: false,
      permissions: MATRIX,
    });
    expect(prisma.permissionProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isActive: false }) as object,
      }),
    );
  });

  it('maps a duplicate name to a conflict on the field', async () => {
    const { service, prisma } = setup();
    prisma.permissionProfile.create.mockRejectedValue(known('P2002'));
    const error = await service
      .create(actor, { name: 'ventas', permissions: MATRIX })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      field: 'name',
      message: 'Ya existe un perfil de permisos con ese nombre.',
    });
  });

  it('does not disguise other errors', async () => {
    const { service, prisma } = setup();
    const failure = new Error('connection lost');
    prisma.permissionProfile.create.mockRejectedValue(failure);
    await expect(
      service.create(actor, { name: 'X', permissions: MATRIX }),
    ).rejects.toBe(failure);
  });
});

describe('PermissionProfilesService.update', () => {
  it('replaces the whole matrix and records the updater', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 5, { permissions: MATRIX });
    const [args] = prisma.permissionProfile.update.mock.calls[0] as [
      {
        where: object;
        data: { updaterUserId: number; permissions: { upsert: object[] } };
      },
    ];
    expect(args.where).toEqual({ id: 5 });
    expect(args.data.updaterUserId).toBe(2);
    expect(args.data.permissions.upsert).toHaveLength(7);
    expect(args.data.permissions.upsert).toContainEqual({
      where: { profileId_section: { profileId: 5, section: 'ATTRIBUTES' } },
      create: { section: 'ATTRIBUTES', level: 'NONE' },
      update: { level: 'NONE' },
    });
  });

  it('leaves the matrix alone when it is not sent', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 5, { name: 'Otro' });
    expect(prisma.permissionProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Otro',
          isActive: undefined,
          updaterUserId: 2,
          permissions: undefined,
        },
      }),
    );
  });

  it('does not record an edit without changes', async () => {
    const { service, prisma } = setup();
    await expect(service.update(actor, 5, {})).resolves.toMatchObject({
      id: 5,
      permissions: expectedMap,
    });
    expect(prisma.permissionProfile.update).not.toHaveBeenCalled();
  });

  it.each([
    [1, 'lo usa 1 empleado activo'],
    [3, 'lo usan 3 empleados activos'],
  ])(
    'blocks deactivation while %d active employees use it',
    async (users, text) => {
      const { service, prisma } = setup();
      prisma.user.count.mockResolvedValue(users);
      const error = await service
        .update(actor, 5, { isActive: false })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect(
        (error as ConflictException).getResponse() as { message: string },
      ).toMatchObject({ message: expect.stringContaining(text) as string });
      expect(prisma.user.count).toHaveBeenCalledWith({
        where: { permissionProfileId: 5, role: Role.EMPLOYEE, isActive: true },
      });
      expect(prisma.permissionProfile.update).not.toHaveBeenCalled();
    },
  );

  it('deactivates a profile that no active employee uses', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 5, { isActive: false });
    expect(prisma.permissionProfile.update).toHaveBeenCalled();
  });

  it('locks the profile row before counting, in one transaction', async () => {
    const { service, prisma } = setup();
    const order: string[] = [];
    prisma.$queryRaw.mockImplementation(() => {
      order.push('lock');
      return Promise.resolve([{ isActive: 1 }]);
    });
    prisma.user.count.mockImplementation(() => {
      order.push('count');
      return Promise.resolve(0);
    });
    prisma.permissionProfile.update.mockImplementation(() => {
      order.push('update');
      return Promise.resolve(stored);
    });
    await service.update(actor, 5, { isActive: false });
    expect(order).toEqual(['lock', 'count', 'update']);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'ReadCommitted',
    });
    const [query, id] = prisma.$queryRaw.mock.calls[0] as [string[], number];
    expect(query.join('?')).toContain(
      'FROM PermissionProfile WHERE id = ? FOR UPDATE',
    );
    expect(id).toBe(5);
  });

  it('does not lock for other edits', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 5, { name: 'Otro', isActive: true });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not count users when reactivating or when already inactive', async () => {
    const { service, prisma } = setup({ ...stored, isActive: false });
    await service.update(actor, 5, { isActive: false });
    await service.update(actor, 5, { isActive: true });
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('maps a duplicate name and a vanished row', async () => {
    const { service, prisma } = setup();
    prisma.permissionProfile.update.mockRejectedValueOnce(known('P2002'));
    await expect(service.update(actor, 5, { name: 'X' })).rejects.toThrow(
      ConflictException,
    );
    prisma.permissionProfile.update.mockRejectedValueOnce(known('P2025'));
    await expect(service.update(actor, 5, { name: 'X' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('answers 404 for unknown and out-of-range ids', async () => {
    const { service, prisma } = setup(null);
    for (const id of [50, 0, -1, 2 ** 31]) {
      await expect(service.update(actor, id, { name: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    }
    expect(prisma.permissionProfile.findUnique).toHaveBeenCalledTimes(1);
  });
});

describe('PermissionProfilesService.get', () => {
  it('names the creator and the updater and maps the levels', async () => {
    const { service, prisma } = setup();
    await expect(service.get(5)).resolves.toMatchObject({
      permissions: expectedMap,
    });
    const [args] = prisma.permissionProfile.findUnique.mock.calls[0] as [
      { where: object; select: Record<string, unknown> },
    ];
    expect(args.where).toEqual({ id: 5 });
    const auditUser = {
      select: { id: true, firstName: true, lastName: true, username: true },
    };
    expect(args.select.creator).toEqual(auditUser);
    expect(args.select.updater).toEqual(auditUser);
  });
});

describe('PermissionProfilesService.list', () => {
  it('filters by state and search, with light references', async () => {
    const { service, prisma } = setup();
    await expect(
      service.list({ page: 2, pageSize: 10, search: 'ven_', isActive: true }),
    ).resolves.toEqual({
      items: [expect.objectContaining({ permissions: expectedMap })],
      total: 1,
      page: 2,
      pageSize: 10,
    });
    const where = { isActive: true, AND: [{ name: { contains: 'ven\\_' } }] };
    const [args] = prisma.permissionProfile.findMany.mock.calls[0] as [
      { select: Record<string, unknown> },
    ];
    expect(args).toMatchObject({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: 10,
      take: 10,
    });
    expect(args.select.creator).toEqual({
      select: { id: true, username: true },
    });
    expect(prisma.permissionProfile.count).toHaveBeenCalledWith({ where });
  });
});
