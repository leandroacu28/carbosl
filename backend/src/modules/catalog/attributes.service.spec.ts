import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  AttributeBlock,
  AttributeValueType,
  Prisma,
  Role,
} from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import { AttributesService } from './attributes.service';

const actor: AuthUser = { id: 2, username: 'admin', role: Role.ADMIN };
const { OPTION, NUMBER, TEXT } = AttributeValueType;

const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
    meta,
  });

const liga = {
  id: 3,
  name: 'Liga',
  valueType: OPTION,
};

function setup(
  current: object | null = liga,
  options = [
    { id: 10, value: 'cerámica', isActive: true },
    { id: 11, value: 'hidráulica', isActive: true },
  ],
) {
  const prisma = {
    attribute: {
      findUnique: jest.fn().mockResolvedValue(current),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 9 }),
      // Answers with the type of the locked row, as the real update does.
      update: jest
        .fn()
        .mockImplementation(
          ({ data }: { data: { valueType?: AttributeValueType } }) =>
            Promise.resolve({
              valueType:
                data.valueType ??
                (current as { valueType?: AttributeValueType } | null)
                  ?.valueType,
            }),
        ),
    },
    attributeOption: {
      findMany: jest.fn().mockResolvedValue(options),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
    },
    sheetValue: { count: jest.fn().mockResolvedValue(0) },
    // The locked attribute row.
    $queryRaw: jest
      .fn()
      .mockResolvedValue(
        current ? [{ valueType: (current as { valueType: AttributeValueType }).valueType }] : [],
      ),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((write: (tx: unknown) => unknown) =>
    write(prisma),
  );
  const service = new AttributesService(prisma as unknown as PrismaService);
  return { service, prisma };
}

const base = {
  name: 'Densidad aparente',
  block: AttributeBlock.PHYSICAL_PROPERTIES,
  valueType: NUMBER,
};

async function rejection(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  return error as { getResponse(): unknown };
}

describe('AttributesService.list', () => {
  it('filters by block and type, in sheet order, matching every word', async () => {
    const { service, prisma } = setup();
    prisma.attribute.count.mockResolvedValue(3);
    await service.list({
      page: 2,
      pageSize: 10,
      search: 'densidad 100%',
      block: AttributeBlock.PHYSICAL_PROPERTIES,
      valueType: NUMBER,
    });
    const where = {
      block: AttributeBlock.PHYSICAL_PROPERTIES,
      valueType: NUMBER,
      AND: [
        { name: { contains: 'densidad' } },
        { name: { contains: '100\\%' } },
      ],
    };
    expect(prisma.attribute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        orderBy: [{ block: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip: 10,
        take: 10,
      }),
    );
    expect(prisma.attribute.count).toHaveBeenCalledWith({ where });
  });

  it.each([true, false])('filters by status %s', async (isActive) => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20, isActive });
    expect(prisma.attribute.count).toHaveBeenCalledWith({
      where: { isActive, AND: [] },
    });
  });

  it('lists every status when none is given', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20 });
    const { where } = (prisma.attribute.count.mock.calls[0] as [{ where: object }])[0];
    expect(where).toHaveProperty('isActive', undefined);
  });
});

describe('AttributesService.create', () => {
  it('records the creator, stores an empty unit as none and defaults the flags', async () => {
    const { service, prisma } = setup();
    await service.create(actor, { ...base, unit: '' });
    expect(prisma.attribute.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          ...base,
          unit: null,
          filterable: false,
          isActive: true,
          creatorUserId: 2,
          options: { create: [] },
        },
      }),
    );
  });

  it('numbers the options in the order given', async () => {
    const { service, prisma } = setup();
    await service.create(actor, {
      ...base,
      valueType: OPTION,
      options: [{ value: 'colado' }, { value: 'apisonado', isActive: false }],
    });
    const data: unknown = expect.objectContaining({
      options: {
        create: [
          { value: 'colado', position: 1, isActive: true },
          { value: 'apisonado', position: 2, isActive: false },
        ],
      },
    });
    expect(prisma.attribute.create).toHaveBeenCalledWith(
      expect.objectContaining({ data }),
    );
  });

  it.each([
    ['options on a number', { ...base, options: [{ value: 'x' }] }, 'valueType'],
    ['an option list without options', { ...base, valueType: OPTION }, 'options'],
    [
      'only inactive options',
      { ...base, valueType: OPTION, options: [{ value: 'x', isActive: false }] },
      'options',
    ],
    [
      'options repeated up to case and accents',
      {
        ...base,
        valueType: OPTION,
        options: [{ value: 'Cerámica' }, { value: 'ceramica' }],
      },
      'options',
    ],
    [
      'an option with an id',
      { ...base, valueType: OPTION, options: [{ id: 4, value: 'x' }] },
      'options',
    ],
  ])('rejects %s', async (_case, dto, field) => {
    const { service, prisma } = setup();
    const error = await rejection(service.create(actor, dto));
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({ field });
    expect(prisma.attribute.create).not.toHaveBeenCalled();
  });

  it('tells a duplicate name from a duplicate option', async () => {
    const { service, prisma } = setup();
    prisma.attribute.create.mockRejectedValueOnce(
      prismaError('P2002', { target: 'Attribute_name_key' }),
    );
    let error = await rejection(service.create(actor, base));
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ field: 'name' });

    prisma.attribute.create.mockRejectedValueOnce(
      prismaError('P2002', { target: 'AttributeOption_attributeId_value_key' }),
    );
    error = await rejection(service.create(actor, base));
    expect(error.getResponse()).toMatchObject({ field: 'options' });
  });
});

describe('AttributesService.update', () => {
  it('keeps the type of an attribute used by technical sheets', async () => {
    const { service, prisma } = setup({ id: 3, name: 'Al2O3', valueType: NUMBER }, []);
    prisma.sheetValue.count.mockResolvedValue(4);
    const result = service.update(actor, 3, { valueType: TEXT });
    await expect(result).rejects.toThrow(ConflictException);
    await expect(result).rejects.toMatchObject({
      response: { field: 'valueType' },
    });
    expect(prisma.sheetValue.count).toHaveBeenCalledWith({
      where: { attributeId: 3 },
    });
    expect(prisma.attribute.update).not.toHaveBeenCalled();
  });

  it('changes the type of an unused attribute', async () => {
    const { service, prisma } = setup({ id: 3, name: 'Al2O3', valueType: NUMBER }, []);
    await service.update(actor, 3, { valueType: TEXT });
    expect(prisma.attribute.update).toHaveBeenCalled();
  });

  it('does not count sheet values when the type stays the same', async () => {
    const { service, prisma } = setup({ id: 3, name: 'Al2O3', valueType: NUMBER }, []);
    prisma.sheetValue.count.mockResolvedValue(4);
    await service.update(actor, 3, { valueType: NUMBER, name: 'Alúmina' });
    expect(prisma.sheetValue.count).not.toHaveBeenCalled();
    expect(prisma.attribute.update).toHaveBeenCalled();
  });

  it('does not record an edit without changes', async () => {
    const { service, prisma } = setup();
    await expect(service.update(actor, 3, {})).resolves.toEqual(liga);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('records the updater and clears the unit when it is emptied', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 3, { unit: '', filterable: false });
    const data: unknown = expect.objectContaining({
      unit: null,
      filterable: false,
      name: undefined,
      updaterUserId: 2,
    });
    expect(prisma.attribute.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data,
      select: { valueType: true },
    });
  });

  it('renames, reorders, deactivates and adds options', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 3, {
      options: [
        { id: 11, value: 'cerámica' },
        { id: 10, value: 'hidráulica', isActive: false },
        { value: 'química' },
      ],
    });
    const { update, create } = prisma.attributeOption;
    // The swapped values first move out of the way of the unique index.
    expect(update.mock.calls.slice(0, 2)).toEqual([
      [{ where: { id: 11 }, data: { value: '\u000111' } }],
      [{ where: { id: 10 }, data: { value: '\u000110' } }],
    ]);
    expect(update.mock.calls.slice(2)).toEqual([
      [
        {
          where: { id: 11 },
          data: { value: 'cerámica', position: 1, isActive: true },
        },
      ],
      [
        {
          where: { id: 10 },
          data: { value: 'hidráulica', position: 2, isActive: false },
        },
      ],
    ]);
    expect(create).toHaveBeenCalledWith({
      data: { value: 'química', position: 3, isActive: true, attributeId: 3 },
    });
  });

  it('asks to refresh when an existing option is missing from the list', async () => {
    const { service, prisma } = setup();
    const error = await rejection(
      service.update(actor, 3, { options: [{ id: 10, value: 'cerámica' }] }),
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ field: 'options' });
    expect(prisma.attributeOption.update).not.toHaveBeenCalled();
  });

  it('validates against the type of the locked row, not an earlier read', async () => {
    // Read as a number outside the transaction, changed to an option list by
    // someone else before the lock: the options sent must fit an option list.
    const { service, prisma } = setup({ id: 3, name: 'Liga', valueType: NUMBER });
    prisma.attribute.update.mockResolvedValue({ valueType: OPTION });
    await service.update(actor, 3, {
      options: [
        { id: 10, value: 'cerámica' },
        { id: 11, value: 'hidráulica' },
      ],
    });
    expect(prisma.attributeOption.update).toHaveBeenCalled();
  });

  it.each([
    [
      'names an option of another attribute',
      [
        { id: 10, value: 'cerámica' },
        { id: 11, value: 'hidráulica' },
        { id: 99, value: 'x' },
      ],
    ],
    [
      'repeats an option',
      [
        { id: 10, value: 'cerámica' },
        { id: 10, value: 'hidráulica' },
        { id: 11, value: 'x' },
      ],
    ],
  ])('rejects options when the list %s', async (_case, options) => {
    const { service, prisma } = setup();
    const error = await rejection(service.update(actor, 3, { options }));
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({ field: 'options' });
    expect(prisma.attributeOption.update).not.toHaveBeenCalled();
  });

  it('keeps an attribute with options as an option list', async () => {
    const { service } = setup();
    const error = await rejection(
      service.update(actor, 3, { valueType: NUMBER }),
    );
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({ field: 'valueType' });
  });

  it('turns an attribute into an option list only with options', async () => {
    const number = { id: 4, name: 'Granulometría', valueType: NUMBER };
    const { service } = setup(number, []);
    await expect(
      service.update(actor, 4, { valueType: OPTION }),
    ).rejects.toThrow(BadRequestException);

    const other = setup(number, []);
    await other.service.update(actor, 4, {
      valueType: OPTION,
      options: [{ value: '-6 mm' }],
    });
    expect(other.prisma.attributeOption.create).toHaveBeenCalled();
  });

  it('answers 404 for unknown and out-of-range ids', async () => {
    const { service, prisma } = setup(null);
    for (const id of [50, 0, 2 ** 31]) {
      await expect(service.update(actor, id, { name: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    }
    expect(prisma.attribute.findUnique).toHaveBeenCalledTimes(1);
  });
});

describe('AttributesService.get', () => {
  it('reads an attribute with the names of its creator and last editor', async () => {
    const { service, prisma } = setup();
    await service.get(3);
    const user = {
      select: { id: true, firstName: true, lastName: true, username: true },
    };
    expect(prisma.attribute.findUnique).toHaveBeenCalledWith({
      where: { id: 3 },
      select: expect.objectContaining({
        createdAt: true,
        updatedAt: true,
        creator: user,
        updater: user,
      }) as unknown,
    });
  });

  it('keeps the light audit references in the list', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, pageSize: 20, search: '' });
    expect(prisma.attribute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          creator: { select: { id: true, username: true } },
          updater: { select: { id: true, username: true } },
        }) as unknown,
      }),
    );
  });

  it('answers 404 for unknown and out-of-range ids', async () => {
    const { service, prisma } = setup(null);
    for (const id of [50, 0, 2 ** 31]) {
      await expect(service.get(id)).rejects.toThrow(NotFoundException);
    }
    expect(prisma.attribute.findUnique).toHaveBeenCalledTimes(1);
  });
});

describe('AttributesService.update (status only)', () => {
  it('deactivates without touching the options and records the updater', async () => {
    const { service, prisma } = setup();
    await service.update(actor, 3, { isActive: false });
    const data: unknown = expect.objectContaining({
      isActive: false,
      name: undefined,
      valueType: undefined,
      updaterUserId: 2,
    });
    expect(prisma.attribute.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data,
      select: { valueType: true },
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.attributeOption.create).not.toHaveBeenCalled();
    expect(prisma.attributeOption.update).not.toHaveBeenCalled();
  });

  it('answers with the detail view, read after the write', async () => {
    const { service, prisma } = setup();
    const detail = {
      ...liga,
      isActive: false,
      creator: null,
      updater: { id: 2, firstName: 'Luis', lastName: 'Gil', username: 'admin' },
    };
    // The first read checks the row exists; the second answers the update.
    prisma.attribute.findUnique
      .mockResolvedValueOnce(liga)
      .mockResolvedValueOnce(detail);
    await expect(
      service.update(actor, 3, { isActive: false }),
    ).resolves.toEqual(detail);
    const user = {
      select: { id: true, firstName: true, lastName: true, username: true },
    };
    expect(prisma.attribute.findUnique).toHaveBeenLastCalledWith({
      where: { id: 3 },
      select: expect.objectContaining({
        creator: user,
        updater: user,
      }) as unknown,
    });
  });

  it('reactivates an attribute without options', async () => {
    const { service, prisma } = setup(
      { id: 4, name: 'Densidad', valueType: NUMBER },
      [],
    );
    await service.update(actor, 4, { isActive: true });
    expect(prisma.attribute.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isActive: true,
          updaterUserId: 2,
        }) as unknown,
      }),
    );
  });
});
