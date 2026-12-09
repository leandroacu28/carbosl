import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import { SectorsService } from './sectors.service';

const actor: AuthUser = { id: 2, username: 'admin', role: Role.ADMIN };

const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
    meta,
  });

function setup(existing: object | null = { id: 5, name: 'Preformados' }) {
  const prisma = {
    sector: {
      findUnique: jest.fn().mockResolvedValue(existing),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 9 }),
      update: jest.fn().mockResolvedValue({ id: 5 }),
    },
  };
  const service = new SectorsService(prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('SectorsService.list', () => {
  it('paginates alphabetically and matches every escaped word', async () => {
    const { service, prisma } = setup();
    prisma.sector.count.mockResolvedValue(41);
    await expect(
      service.list({ page: 3, pageSize: 20, search: 'mono  100%  mono' }),
    ).resolves.toEqual({ items: [], total: 41, page: 3, pageSize: 20 });
    const where = {
      AND: [
        { name: { contains: 'mono' } },
        { name: { contains: '100\\%' } },
      ],
    };
    expect(prisma.sector.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: 40,
        take: 20,
      }),
    );
    expect(prisma.sector.count).toHaveBeenCalledWith({ where });
  });

  it.each([true, false])('filters by status %s', async (isActive) => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20, isActive });
    expect(prisma.sector.count).toHaveBeenCalledWith({
      where: { isActive, AND: [] },
    });
  });

  it('lists every status when none is given', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20 });
    const { where } = (prisma.sector.count.mock.calls[0] as [{ where: object }])[0];
    expect(where).toHaveProperty('isActive', undefined);
  });
});

describe('SectorsService.create', () => {
  it('records the creator and defaults to active', async () => {
    const { service, prisma } = setup();
    await service.create(actor, { name: 'Refractarios' });
    expect(prisma.sector.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { name: 'Refractarios', isActive: true, creatorUserId: 2 },
      }),
    );
  });

  it('maps a duplicate name to a 409 on the name field', async () => {
    const { service, prisma } = setup();
    prisma.sector.create.mockRejectedValue(
      prismaError('P2002', { target: 'Sector_name_key' }),
    );
    const error = await service
      .create(actor, { name: 'Preformados' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      field: 'name',
    });
  });

  it('does not disguise other errors', async () => {
    const { service, prisma } = setup();
    const failure = new Error('connection lost');
    prisma.sector.create.mockRejectedValue(failure);
    await expect(service.create(actor, { name: 'X' })).rejects.toBe(failure);
  });
});

describe('SectorsService.update', () => {
  it('records the updater', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 5, { isActive: false });
    expect(prisma.sector.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5 },
        data: { name: undefined, isActive: false, updaterUserId: 2 },
      }),
    );
  });

  it('does not record an edit without changes', async () => {
    const { service, prisma } = setup();
    await expect(service.update(actor, 5, {})).resolves.toEqual({
      id: 5,
      name: 'Preformados',
    });
    expect(prisma.sector.update).not.toHaveBeenCalled();
  });

  it('answers 404 for unknown, out-of-range and concurrently removed ids', async () => {
    const { service, prisma } = setup(null);
    for (const id of [50, 0, -1, 2 ** 31]) {
      await expect(service.update(actor, id, { name: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    }
    expect(prisma.sector.findUnique).toHaveBeenCalledTimes(1);

    const other = setup();
    other.prisma.sector.update.mockRejectedValue(prismaError('P2025'));
    await expect(
      other.service.update(actor, 5, { name: 'X' }),
    ).rejects.toThrow(NotFoundException);
  });
});

const auditUser = {
  select: { id: true, firstName: true, lastName: true, username: true },
};

describe('SectorsService detail view', () => {
  it('reads a sector with the names of its creator and last editor', async () => {
    const { service, prisma } = setup();
    await service.get(5);
    expect(prisma.sector.findUnique).toHaveBeenCalledWith({
      where: { id: 5 },
      select: expect.objectContaining({
        createdAt: true,
        updatedAt: true,
        creator: auditUser,
        updater: auditUser,
      }) as unknown,
    });
  });

  it('keeps the light audit references in the list', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20, search: '' });
    expect(prisma.sector.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          creator: { select: { id: true, username: true } },
          updater: { select: { id: true, username: true } },
        }) as unknown,
      }),
    );
  });

  it('changes only the status and answers with the detail view', async () => {
    const { service, prisma } = setup();
    const updated = {
      id: 5,
      name: 'Preformados',
      isActive: false,
      creator: { id: 1, firstName: 'Ana', lastName: 'Paz', username: 'ana' },
      updater: { id: 2, firstName: 'Luis', lastName: 'Gil', username: 'admin' },
    };
    prisma.sector.update.mockResolvedValue(updated);
    await expect(
      service.update(actor, 5, { isActive: false }),
    ).resolves.toEqual(updated);
    expect(prisma.sector.update).toHaveBeenCalledWith({
      where: { id: 5 },
      // An undefined name leaves the stored one untouched.
      data: { name: undefined, isActive: false, updaterUserId: 2 },
      select: expect.objectContaining({
        creator: auditUser,
        updater: auditUser,
      }) as unknown,
    });
  });
});
