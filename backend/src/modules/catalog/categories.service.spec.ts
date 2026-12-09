import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from './categories.service';

const actor: AuthUser = { id: 1, username: 'lacuna', role: Role.MASTER };

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
  });

function setup({
  category = { id: 7, name: 'Aislantes' },
  sector = { id: 3 },
}: { category?: object | null; sector?: object | null } = {}) {
  const prisma = {
    sector: { findUnique: jest.fn().mockResolvedValue(sector) },
    category: {
      findUnique: jest.fn().mockResolvedValue(category),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 9 }),
      update: jest.fn().mockResolvedValue({ id: 7 }),
    },
    product: { count: jest.fn().mockResolvedValue(0) },
    // The locked category row, in sector 3.
    $queryRaw: jest.fn().mockResolvedValue([{ sectorId: 3 }]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((write: (tx: unknown) => unknown) =>
    write(prisma),
  );
  const service = new CategoriesService(prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('CategoriesService.list', () => {
  it('filters by sector and matches each word on the category or its sector', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 2, pageSize: 10, search: 'a_b', sectorId: 3 });
    const where = {
      sectorId: 3,
      AND: [
        {
          OR: [
            { name: { contains: 'a\\_b' } },
            { sector: { name: { contains: 'a\\_b' } } },
          ],
        },
      ],
    };
    expect(prisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        orderBy: [{ sector: { name: 'asc' } }, { name: 'asc' }, { id: 'asc' }],
        skip: 10,
        take: 10,
      }),
    );
    expect(prisma.category.count).toHaveBeenCalledWith({ where });
  });

  it('lists every sector when none is given', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20 });
    expect(prisma.category.count).toHaveBeenCalledWith({
      where: { sectorId: undefined, AND: [] },
    });
    const { where } = (prisma.category.count.mock.calls[0] as [{ where: object }])[0];
    expect(where).toHaveProperty('isActive', undefined);
  });

  it.each([true, false])('filters by status %s', async (isActive) => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20, isActive });
    expect(prisma.category.count).toHaveBeenCalledWith({
      where: { sectorId: undefined, isActive, AND: [] },
    });
  });
});

describe('CategoriesService.create', () => {
  it('records the creator and defaults to active', async () => {
    const { service, prisma } = setup();
    await service.create(actor, { sectorId: 3, name: 'Aislantes' });
    expect(prisma.category.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          sectorId: 3,
          name: 'Aislantes',
          isActive: true,
          creatorUserId: 1,
        },
      }),
    );
  });

  it('rejects an unknown sector on the sectorId field', async () => {
    const { service, prisma } = setup({ sector: null });
    const error = await service
      .create(actor, { sectorId: 99, name: 'X' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      field: 'sectorId',
    });
    expect(prisma.category.create).not.toHaveBeenCalled();
  });

  it.each([
    ['P2002', ConflictException],
    ['P2003', BadRequestException],
  ])('maps %s', async (code, type) => {
    const { service, prisma } = setup();
    prisma.category.create.mockRejectedValue(prismaError(code));
    await expect(
      service.create(actor, { sectorId: 3, name: 'Aislantes' }),
    ).rejects.toThrow(type);
  });
});

describe('CategoriesService.update', () => {
  it('moves the category to another existing sector', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 7, { sectorId: 4 });
    expect(prisma.sector.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 4 } }),
    );
    expect(prisma.category.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: {
          sectorId: 4,
          name: undefined,
          isActive: undefined,
          updaterUserId: 1,
        },
      }),
    );
  });

  it('keeps a category with products in its sector', async () => {
    const { service, prisma } = setup();
    prisma.product.count.mockResolvedValue(2);
    const result = service.update(actor, 7, { sectorId: 4 });
    await expect(result).rejects.toThrow(ConflictException);
    await expect(result).rejects.toMatchObject({
      response: { field: 'sectorId' },
    });
    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { categoryId: 7 },
    });
    expect(prisma.category.update).not.toHaveBeenCalled();
  });

  it('lets a category with products keep its sector and be renamed', async () => {
    const { service, prisma } = setup();
    prisma.product.count.mockResolvedValue(2);
    await service.update(actor, 7, { sectorId: 3, name: 'Nuevo' });
    expect(prisma.product.count).not.toHaveBeenCalled();
    expect(prisma.category.update).toHaveBeenCalled();
  });

  it('does not look up the sector when it does not change', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 7, { name: 'Nuevo' });
    expect(prisma.sector.findUnique).not.toHaveBeenCalled();
  });

  it('does not record an edit without changes', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 7, {});
    expect(prisma.category.update).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown category', async () => {
    const { service } = setup({ category: null });
    await expect(service.update(actor, 7, { name: 'X' })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.get(0)).rejects.toThrow(NotFoundException);
  });
});

const auditUser = {
  select: { id: true, firstName: true, lastName: true, username: true },
};

describe('CategoriesService detail view', () => {
  it('reads a category with the names of its creator and last editor', async () => {
    const { service, prisma } = setup();
    await service.get(7);
    expect(prisma.category.findUnique).toHaveBeenCalledWith({
      where: { id: 7 },
      select: expect.objectContaining({
        createdAt: true,
        updatedAt: true,
        sector: { select: { id: true, name: true } },
        creator: auditUser,
        updater: auditUser,
      }) as unknown,
    });
  });

  it('keeps the light audit references in the list', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20, search: '' });
    expect(prisma.category.findMany).toHaveBeenCalledWith(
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
      id: 7,
      name: 'Aislantes',
      isActive: false,
      creator: null,
      updater: { id: 1, firstName: 'Ana', lastName: 'Paz', username: 'lacuna' },
    };
    prisma.category.update.mockResolvedValue(updated);
    await expect(
      service.update(actor, 7, { isActive: false }),
    ).resolves.toEqual(updated);
    expect(prisma.category.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: {
        sectorId: undefined,
        name: undefined,
        isActive: false,
        updaterUserId: 1,
      },
      select: expect.objectContaining({
        creator: auditUser,
        updater: auditUser,
      }) as unknown,
    });
    // Without a sector change there is no lock nor product check.
    expect(prisma.sector.findUnique).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.product.count).not.toHaveBeenCalled();
  });
});
