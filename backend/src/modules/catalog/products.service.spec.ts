import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AttributeValueType, Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import type { PrismaService } from '../../prisma/prisma.service';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NewRevisionDto, type SheetValueDto } from './dto/product.dto';
import { ProductsService } from './products.service';

const actor: AuthUser = { id: 2, username: 'admin', role: Role.ADMIN };

const duplicate = (target: string) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target },
  });

const attribute = (
  id: number,
  name: string,
  valueType: AttributeValueType,
  options: number[] = [],
) => ({
  id,
  name,
  valueType,
  options: options.map((option) => ({ id: option })),
});

/** Template of sector 4. */
const template = [
  {
    required: true,
    attribute: attribute(1, 'Descripción', AttributeValueType.TEXT),
  },
  {
    required: true,
    attribute: attribute(2, 'Liga', AttributeValueType.OPTION, [21, 22]),
  },
  {
    required: false,
    attribute: attribute(3, 'Al2O3', AttributeValueType.NUMBER),
  },
  {
    required: false,
    attribute: attribute(4, 'Compresión', AttributeValueType.SERIES),
  },
];

const product = {
  id: 9,
  name: 'SUPERFLOW 80 FM',
  code: 'M584',
  isActive: true,
  category: {
    id: 5,
    name: 'Autofluyentes',
    sector: { id: 4, name: 'Monolíticos' },
  },
  revisions: [{ number: 1, date: new Date('2021-05-11T00:00:00Z') }],
};

const required: SheetValueDto[] = [
  { attributeId: 1, text: 'Hormigón refractario' },
  { attributeId: 2, optionId: 22 },
];

function setup() {
  const tx = {
    // The locked product or category row, in sector 4.
    $queryRaw: jest.fn().mockResolvedValue([{ sectorId: 4 }]),
    sectorAttribute: {
      findMany: jest.fn().mockImplementation(({ select }: { select: object }) =>
        Promise.resolve(
          'attribute' in select
            ? template
            : template.map((entry, index) => ({
                attributeId: entry.attribute.id,
                position: index + 1,
              })),
        ),
      ),
    },
    product: {
      create: jest.fn().mockResolvedValue({ id: 9 }),
      update: jest.fn().mockResolvedValue({ id: 9 }),
      findUnique: jest.fn().mockResolvedValue(product),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    sheetRevision: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 30, number: 1, detail: null }),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        id: 30,
        number: 1,
        date: new Date('2021-05-11T00:00:00Z'),
        values: [],
      }),
      create: jest.fn().mockResolvedValue({ id: 31 }),
      update: jest.fn().mockResolvedValue({ id: 30 }),
    },
    sheetValue: {
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    productTag: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn(),
  };
  tx.$transaction.mockImplementation((write: (client: unknown) => unknown) =>
    write(tx),
  );
  const service = new ProductsService(tx as unknown as PrismaService);
  return { service, prisma: tx };
}

/** First argument of the first call, typed for the assertions. */
function firstArg<T>(mock: jest.Mock): T {
  return (mock.mock.calls as T[][])[0]![0]!;
}

const valuesOf = (prisma: ReturnType<typeof setup>['prisma']) =>
  firstArg<{ data: { values: { create: unknown[] } } }>(
    prisma.sheetRevision.update,
  ).data.values.create;

describe('ProductsService', () => {
  describe('saveRevision', () => {
    const save = (values: SheetValueDto[], number = 1, date = '2021-05-11') => {
      const { service, prisma } = setup();
      return {
        prisma,
        result: service.saveRevision(actor, 9, number, { date, values }),
      };
    };

    it('replaces the values of the current revision', async () => {
      const { prisma, result } = save([
        ...required,
        { attributeId: 3, text: '> 80', condition: null },
        {
          attributeId: 4,
          points: [
            { temperature: 110, text: '> 60' },
            { temperature: null, text: '71' },
          ],
        },
      ]);
      await result;
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(prisma.sheetValue.deleteMany).toHaveBeenCalledWith({
        where: { revisionId: 30 },
      });
      expect(valuesOf(prisma)).toEqual([
        { attributeId: 1, text: 'Hormigón refractario' },
        { attributeId: 2, optionId: 22 },
        {
          attributeId: 3,
          text: '> 80',
          qualifier: 'GT',
          minValue: '80',
          maxValue: null,
          condition: null,
        },
        {
          attributeId: 4,
          condition: null,
          points: {
            create: [
              {
                position: 1,
                temperature: 110,
                text: '> 60',
                qualifier: 'GT',
                minValue: '60',
                maxValue: null,
              },
              {
                position: 2,
                temperature: null,
                text: '71',
                qualifier: 'EQ',
                minValue: '71',
                maxValue: '71',
              },
            ],
          },
        },
      ]);
    });

    it('leaves empty values out', async () => {
      const { prisma, result } = save([
        ...required,
        { attributeId: 3, text: '' },
        { attributeId: 4, points: [] },
      ]);
      await result;
      expect(valuesOf(prisma)).toHaveLength(2);
    });

    it.each<[string, SheetValueDto[], string]>([
      [
        'a missing required value',
        [required[0]!],
        'Complete los campos obligatorios: Liga.',
      ],
      [
        'an attribute outside the template',
        [...required, { attributeId: 99, text: 'x' }],
        'no forma parte de la plantilla',
      ],
      ['a repeated attribute', [...required, required[0]!], 'repetido'],
      [
        'an inactive or foreign option',
        [required[0]!, { attributeId: 2, optionId: 77 }],
        'Liga: la opción no existe',
      ],
      [
        'text on an option',
        [required[0]!, { attributeId: 2, text: 'x' }],
        'lista de opciones',
      ],
      [
        'an option on a number',
        [...required, { attributeId: 3, optionId: 21 }],
        'no admite opciones',
      ],
      [
        'a condition on a text',
        [{ attributeId: 1, text: 'x', condition: '5 hs' }, required[1]!],
        'no admite condición',
      ],
      [
        'a series on a number',
        [...required, { attributeId: 3, points: [{ text: '1' }] }],
        'no admite una serie',
      ],
      [
        'text on a series',
        [...required, { attributeId: 4, text: '1' }],
        'serie de valores',
      ],
      [
        'a number condition without value',
        [...required, { attributeId: 3, text: '', condition: '5 hs' }],
        'Al2O3: ingrese el valor',
      ],
      [
        'a series condition without points',
        [...required, { attributeId: 4, points: [], condition: '5 hs' }],
        'Compresión: ingrese los valores',
      ],
      [
        'an unreadable number',
        [...required, { attributeId: 3, text: '71 MPa' }],
        'Al2O3: "71 MPa" no es un valor válido',
      ],
      [
        'an unreadable point',
        [...required, { attributeId: 4, points: [{ text: 'abc' }] }],
        'Compresión: "abc"',
      ],
      [
        'repeated temperatures',
        [
          ...required,
          {
            attributeId: 4,
            points: [
              { temperature: 110, text: '1' },
              { temperature: 110, text: '2' },
            ],
          },
        ],
        'temperaturas de ensayo repetidas',
      ],
    ])('rejects %s', async (_label, values, message) => {
      const { prisma, result } = save(values);
      await expect(result).rejects.toThrow(BadRequestException);
      await expect(result).rejects.toThrow(message);
      expect(prisma.sheetRevision.update).not.toHaveBeenCalled();
    });

    it('names the value that failed', async () => {
      const { result } = save([...required, { attributeId: 3, text: 'x' }]);
      await expect(result).rejects.toMatchObject({
        response: { field: 'values.3' },
      });
    });

    it('rejects an impossible date', async () => {
      const { result } = save(required, 1, '2021-02-30');
      await expect(result).rejects.toMatchObject({
        response: { field: 'date', message: 'La fecha no es válida.' },
      });
    });

    it.each(['1899-12-31', '2101-01-01', '0201-05-11'])(
      'rejects the year of %s',
      async (date) => {
        const { result } = save(required, 1, date);
        await expect(result).rejects.toMatchObject({
          response: { field: 'date' },
        });
      },
    );

    it('keeps earlier revisions frozen', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.findFirst.mockResolvedValue({ id: 31, number: 2 });
      const result = service.saveRevision(actor, 9, 1, {
        date: '2021-05-11',
        values: required,
      });
      await expect(result).rejects.toThrow(ConflictException);
      await expect(result).rejects.toThrow(
        'Solo se puede modificar la revisión vigente (Rev. 2)',
      );
      expect(prisma.sheetValue.deleteMany).not.toHaveBeenCalled();
    });

    it('answers 404 for a revision that does not exist', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.findUnique.mockResolvedValue(null);
      await expect(
        service.saveRevision(actor, 9, 7, {
          date: '2021-05-11',
          values: required,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('createRevision', () => {
    const newRevision = (values: SheetValueDto[], number = 2) => {
      const { service, prisma } = setup();
      return {
        prisma,
        result: service.createRevision(actor, 9, {
          number,
          date: '2026-12-07',
          detail: 'Cambio de proveedor.',
          values,
        }),
      };
    };

    it('creates the revision with the given values in one transaction', async () => {
      const { prisma, result } = newRevision([
        ...required,
        { attributeId: 3, text: '> 80' },
      ]);
      await result;
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(firstArg(prisma.sheetRevision.create)).toEqual({
        data: {
          productId: 9,
          number: 2,
          date: new Date('2026-12-07T00:00:00.000Z'),
          detail: 'Cambio de proveedor.',
          creatorUserId: 2,
          values: {
            create: [
              { attributeId: 1, text: 'Hormigón refractario' },
              { attributeId: 2, optionId: 22 },
              {
                attributeId: 3,
                text: '> 80',
                qualifier: 'GT',
                minValue: '80',
                maxValue: null,
                condition: null,
              },
            ],
          },
        },
        select: { id: true },
      });
      // The current revision is not touched: it just stops being the highest.
      expect(prisma.sheetRevision.update).not.toHaveBeenCalled();
      expect(prisma.sheetValue.deleteMany).not.toHaveBeenCalled();
    });

    it.each<[string, SheetValueDto[], string]>([
      [
        'a missing required value',
        [required[0]!],
        'Complete los campos obligatorios: Liga.',
      ],
      [
        'an attribute outside the template',
        [...required, { attributeId: 99, text: 'x' }],
        'no forma parte de la plantilla',
      ],
      [
        'an inactive or foreign option',
        [required[0]!, { attributeId: 2, optionId: 77 }],
        'Liga: la opción no existe',
      ],
      [
        'an unreadable number',
        [...required, { attributeId: 3, text: '71 MPa' }],
        'Al2O3: "71 MPa" no es un valor válido',
      ],
    ])(
      'validates the values like saving does: rejects %s',
      async (_label, values, message) => {
        const { prisma, result } = newRevision(values);
        await expect(result).rejects.toThrow(BadRequestException);
        await expect(result).rejects.toThrow(message);
        expect(prisma.sheetRevision.create).not.toHaveBeenCalled();
      },
    );

    it('requires a number above the current revision', async () => {
      const { prisma, result } = newRevision(required, 1);
      await expect(result).rejects.toThrow(
        'mayor que el de la revisión vigente (Rev. 1)',
      );
      expect(prisma.sheetRevision.create).not.toHaveBeenCalled();
    });

    it('maps a concurrent duplicate number to 409', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.create.mockRejectedValue(
        duplicate('SheetRevision_productId_number_key'),
      );
      await expect(
        service.createRevision(actor, 9, {
          number: 2,
          date: '2026-12-07',
          detail: 'Cambio de proveedor.',
          values: required,
        }),
      ).rejects.toMatchObject({ response: { field: 'number' } });
    });

    it('rejects an impossible date before writing', async () => {
      const { service, prisma } = setup();
      await expect(
        service.createRevision(actor, 9, {
          number: 2,
          date: '2026-02-30',
          detail: 'Cambio de proveedor.',
          values: required,
        }),
      ).rejects.toMatchObject({ response: { field: 'date' } });
      expect(prisma.sheetRevision.create).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    const dto = {
      name: 'SUPERFLOW 80 FM',
      code: 'M584',
      categoryId: 5,
      revision: { number: 1, date: '2021-05-11', values: required },
    };

    it('creates the product with its first revision', async () => {
      const { service, prisma } = setup();
      await service.create(actor, dto);
      expect(firstArg(prisma.product.create)).toMatchObject({
        data: {
          code: 'M584',
          isActive: true,
          creatorUserId: 2,
          revisions: {
            create: {
              number: 1,
              date: new Date('2021-05-11T00:00:00.000Z'),
              values: { create: [{ attributeId: 1 }, { attributeId: 2 }] },
            },
          },
        },
      });
    });

    it.each([
      ['Product_name_key', 'name'],
      ['Product_code_key', 'code'],
    ])('maps duplicate %s to 409 on %s', async (index, field) => {
      const { service, prisma } = setup();
      prisma.product.create.mockRejectedValue(duplicate(index));
      await expect(service.create(actor, dto)).rejects.toMatchObject({
        status: 409,
        response: { field },
      });
    });

    it('rejects an unknown category', async () => {
      const { service, prisma } = setup();
      prisma.$queryRaw.mockResolvedValue([]);
      await expect(service.create(actor, dto)).rejects.toMatchObject({
        response: { field: 'categoryId' },
      });
    });
  });

  describe('update', () => {
    it('keeps the product within its sector', async () => {
      const { service, prisma } = setup();
      prisma.$queryRaw
        .mockResolvedValueOnce([{ sectorId: 4 }])
        .mockResolvedValueOnce([{ sectorId: 8 }]);
      await expect(service.update(actor, 9, { categoryId: 6 })).rejects.toThrow(
        'mismo sector',
      );
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('records who edited the product', async () => {
      const { service, prisma } = setup();
      await service.update(actor, 9, { name: 'Nuevo', isActive: false });
      expect(firstArg(prisma.product.update)).toMatchObject({
        data: { name: 'Nuevo', isActive: false, updaterUserId: 2 },
      });
    });
  });

  describe('revision detail', () => {
    const revisionData = (prisma: ReturnType<typeof setup>['prisma']) =>
      firstArg<{
        data: { detail?: string | null; updaterUserId?: number };
      }>(prisma.sheetRevision.update).data;

    it('stores the detail of a new revision', async () => {
      const { service, prisma } = setup();
      await service.createRevision(actor, 9, {
        number: 2,
        date: '2026-12-07',
        detail: 'Cambio de proveedor.',
        values: required,
      });
      expect(firstArg(prisma.sheetRevision.create)).toMatchObject({
        data: { number: 2, detail: 'Cambio de proveedor.' },
      });
    });

    it.each([
      ['without detail', {}, undefined],
      ['with an empty detail', { detail: '' }, null],
      ['with a detail', { detail: 'Ficha original.' }, 'Ficha original.'],
    ])('creates the first revision %s', async (_, extra, expected) => {
      const { service, prisma } = setup();
      await service.create(actor, {
        name: 'SUPERFLOW 80 FM',
        code: 'M584',
        categoryId: 5,
        revision: {
          number: 1,
          date: '2021-05-11',
          values: required,
          ...extra,
        },
      });
      const revision = firstArg<{
        data: { revisions: { create: { detail?: string | null } } };
      }>(prisma.product.create).data.revisions.create;
      expect(revision.detail).toBe(expected);
    });

    it('leaves the detail unchanged when it is omitted', async () => {
      const { service, prisma } = setup();
      await service.saveRevision(actor, 9, 1, {
        date: '2021-05-11',
        values: required,
      });
      expect(revisionData(prisma).detail).toBeUndefined();
    });

    it('changes the detail of the current revision', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.findFirst.mockResolvedValue({
        id: 31,
        number: 2,
        detail: 'Antes',
      });
      await service.saveRevision(actor, 9, 2, {
        date: '2021-05-11',
        values: required,
        detail: 'Después',
      });
      // A detail-only change still records who edited the revision.
      expect(revisionData(prisma)).toMatchObject({
        detail: 'Después',
        updaterUserId: actor.id,
      });
    });

    it('lets the first revision be left without detail', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.findFirst
        .mockResolvedValueOnce({ id: 30, number: 1, detail: 'Original' })
        .mockResolvedValueOnce(null);
      await service.saveRevision(actor, 9, 1, {
        date: '2021-05-11',
        values: required,
        detail: '',
      });
      expect(revisionData(prisma).detail).toBeNull();
    });

    it('treats the lowest number as the first revision, even if it is not 1', async () => {
      const { service, prisma } = setup();
      // Rev.3 is the only revision, so nothing is numbered below it.
      prisma.sheetRevision.findFirst
        .mockResolvedValueOnce({ id: 40, number: 3, detail: 'Original' })
        .mockResolvedValueOnce(null);
      await service.saveRevision(actor, 9, 3, {
        date: '2021-05-11',
        values: required,
        detail: '   ',
      });
      expect(prisma.sheetRevision.findFirst).toHaveBeenLastCalledWith({
        where: { productId: 9, number: { lt: 3 } },
        select: { id: true },
      });
      // Blank text is stored as no detail, even without the DTO trimming it.
      expect(revisionData(prisma).detail).toBeNull();
    });

    it('does not erase the detail of a later revision', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.findFirst
        .mockResolvedValueOnce({ id: 31, number: 2, detail: 'Motivo' })
        .mockResolvedValueOnce({ id: 30 });
      const result = service.saveRevision(actor, 9, 2, {
        date: '2021-05-11',
        values: required,
        detail: null,
      });
      await expect(result).rejects.toThrow(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: { field: 'detail' },
      });
      expect(prisma.sheetRevision.findFirst).toHaveBeenLastCalledWith({
        where: { productId: 9, number: { lt: 2 } },
        select: { id: true },
      });
      expect(prisma.sheetRevision.update).not.toHaveBeenCalled();
    });

    it('keeps a later revision created before the field without detail', async () => {
      const { service, prisma } = setup();
      prisma.sheetRevision.findFirst.mockResolvedValue({
        id: 31,
        number: 2,
        detail: null,
      });
      await service.saveRevision(actor, 9, 2, {
        date: '2021-05-11',
        values: required,
        detail: '',
      });
      expect(revisionData(prisma).detail).toBeNull();
    });
  });

  describe('NewRevisionDto', () => {
    const errorsOf = async (body: object) => {
      const dto = plainToInstance(NewRevisionDto, {
        number: 2,
        date: '2026-12-07',
        values: required,
        ...body,
      });
      const errors = await validate(dto);
      return errors.flatMap((error) => Object.values(error.constraints ?? {}));
    };

    it.each([
      ['missing', {}],
      ['null', { detail: null }],
      ['blank', { detail: '   ' }],
    ])('requires the detail when it is %s', async (_, body) => {
      expect(await errorsOf(body)).toContain(
        'Indique el motivo de la nueva revisión.',
      );
    });

    it('rejects a detail over 1000 characters', async () => {
      expect(await errorsOf({ detail: 'a'.repeat(1001) })).toEqual([
        'El detalle no puede superar los 1000 caracteres.',
      ]);
    });

    it('accepts and trims a valid detail', async () => {
      const dto = plainToInstance(NewRevisionDto, {
        number: 2,
        date: '2026-12-07',
        detail: `  ${'a'.repeat(1000)}  `,
        values: required,
      });
      expect(await validate(dto)).toEqual([]);
      expect(dto.detail).toHaveLength(1000);
    });

    it.each([
      ['missing', { values: undefined }, 'Los valores deben ser una lista.'],
      ['not a list', { values: 'x' }, 'Los valores deben ser una lista.'],
      [
        'too many',
        { values: Array.from({ length: 501 }, () => ({ attributeId: 1 })) },
        'La ficha tiene demasiados valores.',
      ],
    ])('validates the values when they are %s', async (_, body, message) => {
      expect(
        await errorsOf({ detail: 'Cambio de proveedor.', ...body }),
      ).toContain(message);
    });

    it('validates each value like saving a revision does', async () => {
      const dto = plainToInstance(NewRevisionDto, {
        number: 2,
        date: '2026-12-07',
        detail: 'Cambio de proveedor.',
        values: [{ attributeId: 'x' }],
      });
      const errors = await validate(dto);
      expect(errors.map((error) => error.property)).toEqual(['values']);
    });
  });

  describe('reading', () => {
    it('returns who created and edited each revision, by name', async () => {
      const { service, prisma } = setup();
      const ana = {
        id: 2,
        firstName: 'Ana',
        lastName: 'Gómez',
        username: 'agomez',
      };
      prisma.sheetRevision.findMany.mockResolvedValue([
        {
          id: 31,
          number: 2,
          date: new Date('2026-12-07T00:00:00Z'),
          detail: 'Cambio de proveedor.',
          creator: ana,
          updater: null,
        },
      ]);
      const [revision] = await service.listRevisions(9);
      expect(revision).toMatchObject({
        detail: 'Cambio de proveedor.',
        creator: { firstName: 'Ana', lastName: 'Gómez' },
        updater: null,
        isCurrent: true,
      });
      const { select } = firstArg<{
        select: Record<string, { select?: Record<string, boolean> }>;
      }>(prisma.sheetRevision.findMany);
      expect(select.detail).toBe(true);
      for (const user of [select.creator, select.updater]) {
        expect(user?.select).toMatchObject({ firstName: true, lastName: true });
        expect(user?.select).not.toHaveProperty('passwordHash');
      }
      await service.getRevision(9, 1);
      const view = firstArg<{
        select: Record<string, { select?: Record<string, boolean> }>;
      }>(prisma.sheetRevision.findUnique).select;
      expect(view.detail).toBe(true);
      expect(view.creator?.select).not.toHaveProperty('passwordHash');
    });

    it('returns who created and last edited the product, by name', async () => {
      const { service, prisma } = setup();
      const ana = {
        id: 2,
        firstName: 'Ana',
        lastName: 'Gómez',
        username: 'agomez',
      };
      prisma.product.findUnique.mockResolvedValue({
        ...product,
        creator: ana,
        updater: null,
      });
      const view = await service.get(9);
      expect(view).toMatchObject({
        creator: { firstName: 'Ana', lastName: 'Gómez', username: 'agomez' },
        updater: null,
      });
      const { select } = firstArg<{
        select: Record<string, { select?: Record<string, boolean> }>;
      }>(prisma.product.findUnique);
      for (const user of [select.creator, select.updater]) {
        expect(user?.select).toMatchObject({ firstName: true, lastName: true });
        expect(user?.select).not.toHaveProperty('passwordHash');
      }
      // The list keeps the lighter references.
      await service.list({ page: 1, pageSize: 20, search: '' });
      const list = firstArg<{
        select: Record<string, { select?: Record<string, boolean> }>;
      }>(prisma.product.findMany).select;
      expect(list.creator?.select).not.toHaveProperty('firstName');
    });

    it('answers 404 for an unknown or out-of-range product', async () => {
      const { service, prisma } = setup();
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(service.get(5)).rejects.toThrow(NotFoundException);
      await expect(service.get(2 ** 40)).rejects.toThrow(NotFoundException);
      await expect(service.getRevision(9, 2 ** 40)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns the current revision with values in template order', async () => {
      const { service, prisma } = setup();
      const value = (id: number, name: string) => ({
        text: 'x',
        condition: null,
        qualifier: null,
        minValue: id === 3 ? new Prisma.Decimal('80') : null,
        maxValue: null,
        option: null,
        attribute: { id, name, unit: null, block: 'HEADER', valueType: 'TEXT' },
        points: [],
      });
      prisma.sheetRevision.findUnique.mockResolvedValue({
        id: 30,
        number: 1,
        date: new Date('2021-05-11T00:00:00Z'),
        values: [
          value(50, 'Antiguo'),
          value(3, 'Al2O3'),
          value(1, 'Descripción'),
        ],
      });
      const view = await service.get(9);
      expect(view.currentRevision).toEqual({ number: 1, date: '2021-05-11' });
      expect(view.revision).toMatchObject({
        number: 1,
        date: '2021-05-11',
        isCurrent: true,
      });
      expect(
        view.revision!.values.map((v) => [
          v.attribute.name,
          v.position,
          v.minValue,
        ]),
      ).toEqual([
        ['Descripción', 1, null],
        ['Al2O3', 3, '80'],
        ['Antiguo', null, null],
      ]);
    });
  });
  describe('tags', () => {
    const tagRow = (
      id: number,
      name: string,
      position: number,
      dimension: [number, string, number],
      isActive = true,
    ) => ({
      tag: {
        id,
        name,
        isActive,
        position,
        dimension: {
          id: dimension[0],
          name: dimension[1],
          isActive: true,
          position: dimension[2],
        },
      },
    });

    it('returns the tags grouped by dimension, in display order', async () => {
      const { service, prisma } = setup();
      prisma.productTag.findMany.mockResolvedValue([
        tagRow(30, 'Reductora', 2, [3, 'Atmósfera', 3]),
        tagRow(12, 'Petroquímica', 6, [1, 'Industria', 1]),
        tagRow(29, 'Oxidante', 1, [3, 'Atmósfera', 3], false),
      ]);
      const view = await service.get(9);
      expect(view.tags).toEqual([
        {
          dimension: { id: 1, name: 'Industria', isActive: true },
          tags: [{ id: 12, name: 'Petroquímica', isActive: true }],
        },
        {
          dimension: { id: 3, name: 'Atmósfera', isActive: true },
          tags: [
            { id: 29, name: 'Oxidante', isActive: false },
            { id: 30, name: 'Reductora', isActive: true },
          ],
        },
      ]);
    });

    it('replaces the tags: adds the new ones and removes the missing ones', async () => {
      const { service, prisma } = setup();
      prisma.productTag.findMany
        .mockResolvedValueOnce([{ tagId: 1 }, { tagId: 2 }])
        .mockResolvedValue([]);
      prisma.$queryRaw
        .mockResolvedValueOnce([{ sectorId: 4 }])
        .mockResolvedValueOnce([{ dimensionId: 6 }])
        .mockResolvedValueOnce([{ id: 6, isActive: 1 }])
        .mockResolvedValueOnce([{ id: 3, isActive: 1, dimensionId: 6 }]);
      await service.setTags(actor, 9, { tagIds: [2, 3, 3] });
      // The product is locked, then the added tags' dimensions and then the
      // tags themselves, in the same order a tag move locks them.
      const [, placeQuery, dimensionQuery, tagQuery] = prisma.$queryRaw.mock
        .calls as [TemplateStringsArray, ...unknown[]][];
      const place = placeQuery![0].join('?');
      expect(place).toContain('FROM `Tag`');
      expect(place).not.toContain('FOR ');
      const dimensionSql = dimensionQuery![0].join('?');
      expect(dimensionSql).toContain('FROM `TagDimension`');
      expect(dimensionSql.replace(/\s+/g, ' ').trim()).toMatch(
        /ORDER BY `id` FOR SHARE$/,
      );
      expect(dimensionQuery![1]).toMatchObject({ values: [6] });
      const tagSql = tagQuery![0].join('?');
      expect(tagSql).toContain('FROM `Tag`');
      expect(tagSql.replace(/\s+/g, ' ').trim()).toMatch(
        /ORDER BY `id` FOR SHARE$/,
      );
      expect(tagQuery![1]).toMatchObject({ values: [3] });
      expect(prisma.productTag.createMany).toHaveBeenCalledWith({
        data: [{ productId: 9, tagId: 3, creatorUserId: 2 }],
      });
      expect(prisma.productTag.deleteMany).toHaveBeenCalledWith({
        where: { productId: 9, tagId: { in: [1] } },
      });
      expect(prisma.product.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { updaterUserId: 2 } }),
      );
    });

    it('keeps an inactive tag the product already has', async () => {
      const { service, prisma } = setup();
      prisma.productTag.findMany
        .mockResolvedValueOnce([{ tagId: 5 }])
        .mockResolvedValue([]);
      await service.setTags(actor, 9, { tagIds: [5] });
      // Only the product lock: no tag is added, so none is read.
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prisma.productTag.createMany).not.toHaveBeenCalled();
      expect(prisma.productTag.deleteMany).not.toHaveBeenCalled();
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    it('rejects adding an unknown tag', async () => {
      const { service, prisma } = setup();
      prisma.$queryRaw
        .mockResolvedValueOnce([{ sectorId: 4 }])
        .mockResolvedValueOnce([]);
      await expect(
        service.setTags(actor, 9, { tagIds: [7] }),
      ).rejects.toMatchObject({
        response: {
          message: 'Alguna de las etiquetas seleccionadas no existe.',
          field: 'tagIds',
        },
      });
      expect(prisma.productTag.createMany).not.toHaveBeenCalled();
    });

    it('answers 409 when a tag moved to another dimension meanwhile', async () => {
      const { service, prisma } = setup();
      prisma.$queryRaw
        .mockResolvedValueOnce([{ sectorId: 4 }])
        .mockResolvedValueOnce([{ dimensionId: 6 }])
        .mockResolvedValueOnce([{ id: 6, isActive: 1 }])
        .mockResolvedValueOnce([{ id: 7, isActive: 1, dimensionId: 8 }]);
      await expect(
        service.setTags(actor, 9, { tagIds: [7] }),
      ).rejects.toMatchObject({ status: 409, response: { field: 'tagIds' } });
      expect(prisma.productTag.createMany).not.toHaveBeenCalled();
    });

    it.each([
      [0, 1],
      [1, 0],
    ])(
      'rejects adding an inactive tag (tag %i, dimension %i)',
      async (tagActive, dimensionActive) => {
        const message = 'No se pueden asignar etiquetas inactivas.';
        const { service, prisma } = setup();
        prisma.$queryRaw
          .mockResolvedValueOnce([{ sectorId: 4 }])
          .mockResolvedValueOnce([{ dimensionId: 6 }])
          .mockResolvedValueOnce([{ id: 6, isActive: dimensionActive }])
          .mockResolvedValueOnce([
            { id: 7, isActive: tagActive, dimensionId: 6 },
          ]);
        await expect(
          service.setTags(actor, 9, { tagIds: [7] }),
        ).rejects.toMatchObject({ response: { message, field: 'tagIds' } });
        expect(prisma.productTag.createMany).not.toHaveBeenCalled();
      },
    );

    it('answers 404 for an unknown product', async () => {
      const { service, prisma } = setup();
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(service.setTags(actor, 99, { tagIds: [] })).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        service.setTags(actor, 2 ** 31, { tagIds: [] }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('filters the list by every given tag', async () => {
      const { service, prisma } = setup();
      await service.list({ page: 1, pageSize: 20, tagIds: [3, 7, 3] });
      const { where } = firstArg<{ where: { AND: unknown } }>(
        prisma.product.findMany,
      );
      expect(where.AND).toEqual([
        { tags: { some: { tagId: 3 } } },
        { tags: { some: { tagId: 7 } } },
      ]);
    });

    it.each([true, false])(
      'filters the list by status %s',
      async (isActive) => {
        const { service, prisma } = setup();
        await service.list({ page: 1, pageSize: 20, isActive });
        const { where } = firstArg<{ where: object }>(prisma.product.findMany);
        expect(where).toHaveProperty('isActive', isActive);
      },
    );

    it('lists every status when none is given', async () => {
      const { service, prisma } = setup();
      await service.list({ page: 1, pageSize: 20 });
      const { where } = firstArg<{ where: object }>(prisma.product.findMany);
      expect(where).toHaveProperty('isActive', undefined);
    });
  });
});
