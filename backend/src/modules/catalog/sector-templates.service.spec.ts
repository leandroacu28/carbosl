import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import { SectorTemplatesService } from './sector-templates.service';

const actor: AuthUser = { id: 2, username: 'admin', role: Role.ADMIN };

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
  });

const rows = [
  { id: 1, attributeId: 7, position: 1 },
  { id: 2, attributeId: 8, position: 2 },
  { id: 3, attributeId: 9, position: 3 },
];

function setup() {
  const prisma = {
    sector: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 4, name: 'Preformados', isActive: true, attributes: [] }),
      update: jest.fn().mockResolvedValue({ id: 4 }),
    },
    attribute: {
      findUnique: jest.fn().mockResolvedValue({ isActive: true }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    sectorAttribute: {
      count: jest.fn().mockResolvedValue(3),
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn().mockResolvedValue({ id: 2, position: 2 }),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((write: (tx: unknown) => unknown) =>
    write(prisma),
  );
  const service = new SectorTemplatesService(prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('SectorTemplatesService', () => {
  it('returns the sector with its attributes in order', async () => {
    const { service, prisma } = setup();
    await expect(service.get(4)).resolves.toEqual({
      sector: { id: 4, name: 'Preformados', isActive: true },
      items: [],
    });
    expect(prisma.sector.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 4 } }),
    );
  });

  it('answers 404 for an unknown or out-of-range sector', async () => {
    const { service, prisma } = setup();
    prisma.sector.findUnique.mockResolvedValue(null);
    await expect(service.get(99)).rejects.toThrow(NotFoundException);
    await expect(service.get(2 ** 31)).rejects.toThrow(NotFoundException);
    await expect(
      service.add(actor, 0, { attributeId: 1 }),
    ).rejects.toThrow(NotFoundException);
    prisma.sector.update.mockRejectedValue(prismaError('P2025'));
    await expect(
      service.add(actor, 99, { attributeId: 1 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('offers only active attributes missing from the template', async () => {
    const { service, prisma } = setup();
    await service.available(4);
    expect(prisma.attribute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, sectors: { none: { sectorId: 4 } } },
      }),
    );
  });

  it('appends an attribute, locking the sector and recording the editor', async () => {
    const { service, prisma } = setup();
    await service.add(actor, 4, { attributeId: 12, required: true });
    expect(prisma.sector.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 4 },
        data: { updaterUserId: 2 },
      }),
    );
    expect(prisma.sectorAttribute.create).toHaveBeenCalledWith({
      data: { sectorId: 4, attributeId: 12, position: 4, required: true },
    });
    // Reads after the lock must see what concurrent writes committed.
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'ReadCommitted',
    });
  });

  it.each([
    [null, 'El atributo seleccionado no existe.'],
    [{ isActive: false }, 'El atributo seleccionado está inactivo.'],
  ])('rejects attribute %j', async (attribute, message) => {
    const { service, prisma } = setup();
    prisma.attribute.findUnique.mockResolvedValue(attribute);
    const error = await service
      .add(actor, 4, { attributeId: 12 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      message,
      field: 'attributeId',
    });
    expect(prisma.sectorAttribute.create).not.toHaveBeenCalled();
  });

  it('reports an attribute already in the template', async () => {
    const { service, prisma } = setup();
    prisma.sectorAttribute.create.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.add(actor, 4, { attributeId: 7 }),
    ).rejects.toThrow(ConflictException);
  });

  it('changes whether an attribute is required', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 4, 8, { required: false });
    expect(prisma.sectorAttribute.updateMany).toHaveBeenCalledWith({
      where: { sectorId: 4, attributeId: 8 },
      data: { required: false },
    });
    prisma.sectorAttribute.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.update(actor, 4, 99, { required: true }),
    ).rejects.toThrow(NotFoundException);
    // Out of range for the column: answered before reaching the database.
    prisma.sectorAttribute.updateMany.mockClear();
    await expect(
      service.update(actor, 4, 2 ** 31, { required: true }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.sectorAttribute.updateMany).not.toHaveBeenCalled();
  });

  it('removes an attribute and closes the gap', async () => {
    const { service, prisma } = setup();
    await service.remove(actor, 4, 8);
    expect(prisma.sectorAttribute.delete).toHaveBeenCalledWith({
      where: { id: 2 },
    });
    expect(prisma.sectorAttribute.updateMany).toHaveBeenCalledWith({
      where: { sectorId: 4, position: { gt: 2 } },
      data: { position: { decrement: 1 } },
    });
    prisma.sectorAttribute.findUnique.mockResolvedValue(null);
    await expect(service.remove(actor, 4, 99)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('reorders only the rows that move', async () => {
    const { service, prisma } = setup();
    await service.reorder(actor, 4, { attributeIds: [7, 9, 8] });
    expect(prisma.sectorAttribute.update.mock.calls).toEqual([
      [{ where: { id: 3 }, data: { position: 2 } }],
      [{ where: { id: 2 }, data: { position: 3 } }],
    ]);
  });

  it.each([[[7, 8]], [[7, 8, 9, 10]], [[7, 8, 8]], [[7, 8, 10]]])(
    'rejects the order %j that does not match the template',
    async (attributeIds) => {
      const { service, prisma } = setup();
      await expect(
        service.reorder(actor, 4, { attributeIds }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.sectorAttribute.update).not.toHaveBeenCalled();
    },
  );
});
