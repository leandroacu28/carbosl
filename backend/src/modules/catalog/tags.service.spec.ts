import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import { tagRowOrder, TagsService } from './tags.service';

const actor: AuthUser = { id: 2, username: 'admin', role: Role.ADMIN };

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
  });

const dimension = { id: 3, name: 'Atmósfera', tags: [] };
const tagRow = { id: 10, name: 'Oxidante', dimension: { id: 3 } };

/** Raw writes, with the SQL on one line and its parameters. */
function rawWrites(prisma: { $executeRaw: jest.Mock }) {
  return (prisma.$executeRaw.mock.calls as unknown[][]).map((call) => ({
    sql: (call[0] as TemplateStringsArray)
      .join('?')
      .replace(/\s+/g, ' ')
      .trim(),
    values: call.slice(1),
  }));
}

function setup() {
  const prisma = {
    // Tag locks read the tag's place; dimension locks read dimension rows.
    // Dimension locks by id return only the dimensions asked for.
    // Dimension 2 is inactive.
    $queryRaw: jest.fn((sql: TemplateStringsArray, ...values: unknown[]) => {
      if (sql.join('?').includes('FROM `Tag`')) {
        return Promise.resolve([{ dimensionId: 3, position: 2 }]);
      }
      const rows = [
        { id: 1, position: 1, isActive: 1 },
        { id: 2, position: 2, isActive: 0 },
        { id: 3, position: 3, isActive: 1 },
      ];
      const ids = (values[0] as { values?: unknown[] } | undefined)?.values;
      return Promise.resolve(
        ids ? rows.filter((row) => ids.includes(row.id)) : rows,
      );
    }),
    tagDimension: {
      findMany: jest.fn().mockResolvedValue([dimension]),
      findUnique: jest.fn().mockResolvedValue(dimension),
      create: jest.fn().mockResolvedValue({ id: 4 }),
      update: jest.fn().mockResolvedValue({ id: 3 }),
    },
    tag: {
      count: jest.fn().mockResolvedValue(7),
      create: jest.fn().mockResolvedValue({ id: 50 }),
      findMany: jest.fn().mockResolvedValue([
        { id: 10, position: 1 },
        { id: 11, position: 2 },
      ]),
      findUnique: jest.fn().mockResolvedValue(tagRow),
      update: jest.fn().mockResolvedValue({ id: 10 }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((write: (tx: unknown) => unknown) =>
    write(prisma),
  );
  const service = new TagsService(prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('TagsService', () => {
  it('lists only active dimensions and tags unless asked otherwise', async () => {
    const { service, prisma } = setup();
    await service.list({});
    await service.list({ includeInactive: true });
    const calls = prisma.tagDimension.findMany.mock.calls as {
      where: unknown;
      select: { tags: { where: unknown } };
    }[][];
    expect(calls[0]![0]!.where).toEqual({ isActive: true });
    expect(calls[0]![0]!.select.tags.where).toEqual({ isActive: true });
    expect(calls[1]![0]!.where).toBeUndefined();
    expect(calls[1]![0]!.select.tags.where).toBeUndefined();
  });

  it('answers 404 for unknown or out-of-range ids', async () => {
    const { service, prisma } = setup();
    prisma.tagDimension.findUnique.mockResolvedValue(null);
    await expect(service.getDimension(99)).rejects.toThrow(NotFoundException);
    await expect(service.getDimension(2 ** 31)).rejects.toThrow(
      NotFoundException,
    );
    prisma.tag.findUnique.mockResolvedValue(null);
    await expect(
      service.updateTagWithDimension(actor, 99, { name: 'X' }),
    ).rejects.toThrow('La etiqueta no existe.');
    await expect(
      service.updateTagWithDimension(actor, 2 ** 31, {}),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.tag.findUnique).toHaveBeenCalledTimes(1);
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(service.createTag(actor, 99, { name: 'X' })).rejects.toThrow(
      'La dimensión no existe.',
    );
    await expect(service.createTag(actor, 0, { name: 'X' })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.tag.create).not.toHaveBeenCalled();
  });

  it('appends new dimensions and tags after locking', async () => {
    const { service, prisma } = setup();
    await service.createDimension(actor, { name: 'Exigencias' });
    expect(prisma.tagDimension.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Exigencias',
          position: 4,
          isActive: true,
          creatorUserId: 2,
        },
      }),
    );
    await service.createTag(actor, 3, { name: 'Vacío', isActive: false });
    expect(prisma.tag.count).toHaveBeenCalledWith({
      where: { dimensionId: 3 },
    });
    expect(prisma.tag.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          dimensionId: 3,
          name: 'Vacío',
          position: 8,
          isActive: false,
          creatorUserId: 2,
        },
      }),
    );
    // Each write locked its rows first.
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('maps duplicate names to 409 on the name field', async () => {
    const { service, prisma } = setup();
    prisma.tagDimension.create.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.createDimension(actor, { name: 'industria' }),
    ).rejects.toMatchObject({
      response: {
        message: 'Ya existe una dimensión con ese nombre.',
        field: 'name',
      },
    });
    prisma.tag.update.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.updateTagWithDimension(actor, 10, { name: 'Reductora' }),
    ).rejects.toMatchObject({
      response: {
        message: 'Ya existe una etiqueta con ese nombre en la dimensión.',
        field: 'name',
      },
    });
  });

  it('maps a row deleted meanwhile to 404', async () => {
    const { service, prisma } = setup();
    prisma.tagDimension.update.mockRejectedValue(prismaError('P2025'));
    await expect(
      service.updateDimension(actor, 3, { isActive: false }),
    ).rejects.toThrow('La dimensión no existe.');
  });

  it('skips the write when nothing changes', async () => {
    const { service, prisma } = setup();
    await service.updateDimension(actor, 3, {});
    await service.updateTagWithDimension(actor, 10, {});
    await service.updateTagWithDimension(actor, 10, { dimensionId: 3 });
    expect(prisma.tagDimension.update).not.toHaveBeenCalled();
    expect(prisma.tag.update).not.toHaveBeenCalled();
  });

  it('records who edited', async () => {
    const { service, prisma } = setup();
    await service.updateTagWithDimension(actor, 10, { isActive: false });
    expect(prisma.tag.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 10 },
        data: { name: undefined, isActive: false, updaterUserId: 2 },
      }),
    );
  });

  it('reorders, writing only the moved rows', async () => {
    const { service, prisma } = setup();
    await service.reorderDimensions({ dimensionIds: [1, 3, 2] });
    expect(prisma.tagDimension.update).toHaveBeenCalledTimes(2);
    expect(prisma.tagDimension.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 3 }, data: { position: 2 } }),
    );
    expect(prisma.tagDimension.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 2 }, data: { position: 3 } }),
    );
    await service.reorderTags(3, { tagIds: [11, 10] });
    expect(prisma.tag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { dimensionId: 3 } }),
    );
    // Only the position: a new order is not an edit of the tags.
    expect(prisma.tag.update).not.toHaveBeenCalled();
    expect(rawWrites(prisma)).toEqual([
      {
        sql: 'UPDATE `Tag` SET `position` = ? WHERE `id` = ?',
        values: [1, 11],
      },
      {
        sql: 'UPDATE `Tag` SET `position` = ? WHERE `id` = ?',
        values: [2, 10],
      },
    ]);
  });

  it('reads a tag with the names of its creator and last editor', async () => {
    const { service, prisma } = setup();
    await service.getTag(10);
    const user = {
      select: { id: true, firstName: true, lastName: true, username: true },
    };
    expect(prisma.tag.findUnique).toHaveBeenCalledWith({
      where: { id: 10 },
      select: expect.objectContaining({
        createdAt: true,
        updatedAt: true,
        creator: user,
        updater: user,
      }) as unknown,
    });
  });

  it.each([[[1, 2]], [[1, 2, 2]], [[1, 2, 3, 4]], [[1, 2, 9]]])(
    'answers 409 to a stale order %j',
    async (dimensionIds) => {
      const { service, prisma } = setup();
      await expect(service.reorderDimensions({ dimensionIds })).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.tagDimension.update).not.toHaveBeenCalled();
    },
  );

  it('answers 409 to a stale tag order', async () => {
    const { service, prisma } = setup();
    await expect(
      service.reorderTags(3, { tagIds: [10] }),
    ).rejects.toMatchObject({
      response: { field: 'tagIds' },
    });
    expect(prisma.tag.update).not.toHaveBeenCalled();
  });
});

const duplicateOn = (index: string) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target: index },
  });

describe('TagsService flat tags', () => {
  it('lists tags in selector order, filtering and searching both names', async () => {
    const { service, prisma } = setup();
    Object.assign(prisma.tag, { findMany: jest.fn().mockResolvedValue([]) });
    await service.listTags({
      page: 2,
      pageSize: 10,
      search: ' red  oxi ',
      dimensionId: 3,
      isActive: false,
      sortBy: 'order',
      sortDir: 'asc',
    });
    expect(prisma.tag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          dimensionId: 3,
          isActive: false,
          AND: [
            {
              OR: [
                { name: { contains: 'red' } },
                { dimension: { name: { contains: 'red' } } },
              ],
            },
            {
              OR: [
                { name: { contains: 'oxi' } },
                { dimension: { name: { contains: 'oxi' } } },
              ],
            },
          ],
        },
        orderBy: [
          { dimension: { position: 'asc' } },
          { dimensionId: 'asc' },
          { position: 'asc' },
          { id: 'asc' },
        ],
        skip: 10,
        take: 10,
      }),
    );
    expect(prisma.tag.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ dimensionId: 3 }) as unknown,
    });
  });

  it('passes the chosen order to the query', async () => {
    const { service, prisma } = setup();
    Object.assign(prisma.tag, { findMany: jest.fn().mockResolvedValue([]) });
    await service.listTags({
      page: 1,
      pageSize: 20,
      sortBy: 'dimension',
      sortDir: 'desc',
    });
    expect(prisma.tag.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: tagRowOrder('dimension', 'desc') }),
    );
  });

  it('keeps the selector order, reversing every key for desc', () => {
    expect(tagRowOrder('order', 'asc')).toEqual([
      { dimension: { position: 'asc' } },
      { dimensionId: 'asc' },
      { position: 'asc' },
      { id: 'asc' },
    ]);
    expect(tagRowOrder('order', 'desc')).toEqual([
      { dimension: { position: 'desc' } },
      { dimensionId: 'desc' },
      { position: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('sorts by dimension name, keeping tags in position order', () => {
    expect(tagRowOrder('dimension', 'asc')).toEqual([
      { dimension: { name: 'asc' } },
      { dimensionId: 'asc' },
      { position: 'asc' },
      { id: 'asc' },
    ]);
    // Only the dimensions are reversed; the id still breaks ties.
    expect(tagRowOrder('dimension', 'desc')).toEqual([
      { dimension: { name: 'desc' } },
      { dimensionId: 'desc' },
      { position: 'asc' },
      { id: 'asc' },
    ]);
  });

  it('requires exactly one dimension on create', async () => {
    const { service, prisma } = setup();
    await expect(
      service.createTagWithDimension(actor, { name: 'Vidrio' }),
    ).rejects.toMatchObject({ response: { field: 'dimensionId' } });
    await expect(
      service.createTagWithDimension(actor, {
        name: 'Vidrio',
        dimensionId: 3,
        dimensionName: 'Nueva',
      }),
    ).rejects.toMatchObject({ response: { field: 'dimensionId' } });
    await expect(
      service.updateTagWithDimension(actor, 10, {
        dimensionId: 3,
        dimensionName: 'Nueva',
      }),
    ).rejects.toMatchObject({ response: { field: 'dimensionId' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('appends a tag to an existing dimension after locking it', async () => {
    const { service, prisma } = setup();
    await service.createTagWithDimension(actor, {
      name: 'Vidrio',
      dimensionId: 3,
    });
    expect(prisma.tagDimension.create).not.toHaveBeenCalled();
    expect(prisma.tag.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          dimensionId: 3,
          name: 'Vidrio',
          position: 8,
          isActive: true,
          creatorUserId: 2,
        },
      }),
    );
  });

  it('creates a new dimension and the tag in one transaction', async () => {
    const { service, prisma } = setup();
    prisma.tag.count.mockResolvedValue(0);
    await service.createTagWithDimension(actor, {
      name: 'Vidrio',
      dimensionName: 'Sector',
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.tagDimension.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Sector',
          position: 4,
          isActive: true,
          creatorUserId: 2,
        },
      }),
    );
    expect(prisma.tag.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dimensionId: 4,
          position: 1,
        }) as unknown,
      }),
    );
  });

  it('answers 400 on the dimension field when it does not exist', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(
      service.createTagWithDimension(actor, {
        name: 'Vidrio',
        dimensionId: 99,
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { field: 'dimensionId' },
    });
    expect(prisma.tag.create).not.toHaveBeenCalled();
  });

  it('maps duplicates to the dimension or the tag name', async () => {
    const { service, prisma } = setup();
    prisma.tagDimension.create.mockRejectedValue(
      duplicateOn('TagDimension_name_key'),
    );
    await expect(
      service.createTagWithDimension(actor, {
        name: 'Vidrio',
        dimensionName: 'industria',
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { field: 'dimensionName' },
    });
    prisma.tag.create.mockRejectedValue(
      duplicateOn('Tag_dimensionId_name_key'),
    );
    await expect(
      service.createTagWithDimension(actor, { name: 'vidrio', dimensionId: 3 }),
    ).rejects.toMatchObject({ status: 409, response: { field: 'name' } });
  });

  it('moves a tag to the end of another dimension and closes the gap', async () => {
    const { service, prisma } = setup();
    prisma.tag.count.mockResolvedValue(4);
    await service.updateTagWithDimension(actor, 10, {
      dimensionId: 1,
      name: 'Vidrio',
    });
    // Locks both dimensions (one statement, id order), then the tag.
    const sql = (prisma.$queryRaw.mock.calls as unknown[][]).map((call) => [
      (call[0] as TemplateStringsArray).join('?'),
      ...call.slice(1),
    ]);
    expect(sql[0]![0]).toContain('FROM `TagDimension`');
    expect(sql[1]![0]).toContain('FROM `Tag`');
    expect(prisma.tag.count).toHaveBeenCalledWith({
      where: { dimensionId: 1 },
    });
    expect(prisma.tag.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 10 },
        data: {
          name: 'Vidrio',
          isActive: undefined,
          updaterUserId: 2,
          dimensionId: 1,
          position: 5,
        },
      }),
    );
    // The tags after it move up without being marked as edited: only the
    // position changes, not updaterUserId or updatedAt.
    const [shift] = rawWrites(prisma);
    expect(shift!.sql).toMatch(
      /^UPDATE `Tag` SET `position` = `position` - 1 WHERE/,
    );
    expect(shift!.sql).not.toMatch(/updaterUserId|updatedAt/);
    expect(shift!.values).toEqual([3, 2]);
    expect(prisma.tag.updateMany).not.toHaveBeenCalled();
  });

  it('moves a tag into a new dimension', async () => {
    const { service, prisma } = setup();
    prisma.tag.count.mockResolvedValue(0);
    await service.updateTagWithDimension(actor, 10, {
      dimensionName: 'Sector',
    });
    expect(prisma.tagDimension.create).toHaveBeenCalled();
    expect(prisma.tag.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dimensionId: 4,
          position: 1,
        }) as unknown,
      }),
    );
    expect(rawWrites(prisma)).toHaveLength(1);
  });

  it('does not touch positions when the dimension stays', async () => {
    const { service, prisma } = setup();
    await service.updateTagWithDimension(actor, 10, {
      dimensionId: 3,
      name: 'Neutra',
    });
    expect(prisma.tag.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { name: 'Neutra', isActive: undefined, updaterUserId: 2 },
      }),
    );
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('answers 409 when the tag moved meanwhile', async () => {
    const { service, prisma } = setup();
    prisma.tag.findUnique.mockResolvedValue({
      ...tagRow,
      dimension: { id: 2 },
    });
    await expect(
      service.updateTagWithDimension(actor, 10, { dimensionId: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    // No field: the form shows it as a general alert.
    await expect(
      service.updateTagWithDimension(actor, 10, { dimensionId: 1 }),
    ).rejects.not.toHaveProperty('response.field');
    expect(prisma.tag.update).not.toHaveBeenCalled();
  });

  it('refuses to create a tag in an inactive dimension', async () => {
    const { service, prisma } = setup();
    await expect(
      service.createTagWithDimension(actor, { name: 'Vidrio', dimensionId: 2 }),
    ).rejects.toMatchObject({
      status: 400,
      response: {
        field: 'dimensionId',
        message:
          'La dimensión seleccionada está inactiva. Elija una dimensión activa.',
      },
    });
    expect(prisma.tag.create).not.toHaveBeenCalled();
  });

  it('refuses to move a tag into an inactive dimension', async () => {
    const { service, prisma } = setup();
    await expect(
      service.updateTagWithDimension(actor, 10, { dimensionId: 2 }),
    ).rejects.toMatchObject({
      status: 400,
      response: { field: 'dimensionId' },
    });
    expect(prisma.tag.update).not.toHaveBeenCalled();
  });
});
