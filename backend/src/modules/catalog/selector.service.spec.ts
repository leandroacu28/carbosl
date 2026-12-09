import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AttributeValueType, Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { SelectorSearchDto } from './dto/selector.dto';
import { SelectorService } from './selector.service';

const TEMPERATURE = {
  id: 17,
  name: 'Temperatura máxima de uso continuo',
  unit: 'ºC',
  valueType: AttributeValueType.NUMBER,
  options: [],
};
const BOND = {
  id: 3,
  name: 'Liga',
  unit: null,
  valueType: AttributeValueType.OPTION,
  // Option 9 (química) is inactive, so it is not listed.
  options: [
    { id: 1, value: 'cerámica' },
    { id: 2, value: 'hidráulica' },
  ],
};
const GRAIN = {
  id: 29,
  name: 'Granulometría',
  unit: 'mm',
  valueType: AttributeValueType.NUMBER,
  options: [],
};
/** Filterable, but in no template. */
const PERMEABILITY = {
  id: 21,
  name: 'Permeabilidad',
  unit: 'cdarcy',
  valueType: AttributeValueType.NUMBER,
  options: [],
};

const AGLOMERADOS = 2;
const MONOLITICOS = 4;
const INACTIVE_SECTOR = 6;
/** Active sector templates (filterable attributes only). */
interface FacetRow {
  id: number;
  name: string;
  unit: string | null;
  valueType: AttributeValueType;
  options: { id: number; value: string }[];
}
const TEMPLATES: Record<number, FacetRow[]> = {
  [AGLOMERADOS]: [TEMPERATURE, BOND],
  [MONOLITICOS]: [TEMPERATURE, GRAIN],
};
/** Active categories of active sectors, with their sector. */
const CATEGORIES: Record<number, number> = { 5: AGLOMERADOS, 7: MONOLITICOS };
const INACTIVE_CATEGORY = 8;

const DIMENSIONS = [
  {
    id: 1,
    name: 'Industria',
    tags: [
      { id: 10, name: 'Petroquímica y refinería' },
      { id: 11, name: 'Siderurgia' },
    ],
  },
  { id: 3, name: 'Atmósfera', tags: [{ id: 30, name: 'Reductora' }] },
];
/** Tag 99 is inactive, so no dimension lists it. */
const INACTIVE_TAG = 99;

const value = (
  attributeId: number,
  fields: {
    text?: string;
    qualifier?: 'EQ' | 'GT' | 'LT' | 'RANGE' | 'NOT_APPLICABLE';
    min?: string;
    max?: string;
    option?: { id: number; value: string };
  },
) => ({
  attributeId,
  text: fields.text ?? null,
  qualifier: fields.qualifier ?? null,
  minValue: fields.min === undefined ? null : new Prisma.Decimal(fields.min),
  maxValue: fields.max === undefined ? null : new Prisma.Decimal(fields.max),
  option: fields.option ?? null,
});

type Value = ReturnType<typeof value>;

const temperature = (degrees: string) =>
  value(TEMPERATURE.id, {
    text: degrees,
    qualifier: 'EQ',
    min: degrees,
    max: degrees,
  });

const revision = (number: number, values: Value[]) => ({
  number,
  date: new Date('2021-05-11T00:00:00Z'),
  values,
});

const product = (
  id: number,
  name: string,
  tagIds: number[],
  values: Value[] | null,
  revisions = values === null ? [] : [revision(1, values)],
) => ({
  id,
  name,
  code: `P${id}`,
  category: {
    id: 5,
    name: 'Alta Alúmina',
    sector: { id: AGLOMERADOS, name: 'Aglomerados' },
  },
  revisions,
  tags: tagIds.map((tagId) => ({ tagId })),
});

const PRODUCTS = [
  product(1, 'CARBOXITE 101', [10, 30], [
    temperature('1650'),
    value(BOND.id, { option: BOND.options[0]! }),
  ]),
  product(2, 'SUPERFLOW 80 FM', [11], [
    temperature('1500'),
    value(BOND.id, { option: BOND.options[1]! }),
  ]),
  product(3, 'Sin ficha', [10], null),
];

interface InWhere {
  id?: { in: number[] };
  sectors?: { some: { sector: { id?: { in: number[] } } } };
}

function setup(products: unknown[] = PRODUCTS) {
  const prisma = {
    tagDimension: { findMany: jest.fn().mockResolvedValue(DIMENSIONS) },
    sector: {
      findMany: jest.fn(({ where }: { where: InWhere }) =>
        Promise.resolve(
          where
            .id!.in.filter((id) => id in TEMPLATES)
            .map((id) => ({ id })),
        ),
      ),
    },
    category: {
      findMany: jest.fn(({ where }: { where: InWhere }) =>
        Promise.resolve(
          where
            .id!.in.filter((id) => id in CATEGORIES)
            .map((id) => ({ id, sectorId: CATEGORIES[id]! })),
        ),
      ),
    },
    attribute: {
      findMany: jest.fn(({ where }: { where: InWhere }) => {
        const scope = where.sectors!.some.sector.id?.in ?? [
          AGLOMERADOS,
          MONOLITICOS,
        ];
        const rows = new Map(
          scope
            .flatMap((sectorId) => TEMPLATES[sectorId] ?? [])
            .map((row) => [row.id, row]),
        );
        return Promise.resolve(
          [...rows.values()].sort((a, b) => a.name.localeCompare(b.name)),
        );
      }),
    },
    product: { findMany: jest.fn().mockResolvedValue(products) },
  };
  const service = new SelectorService(prisma as unknown as PrismaService);
  return { prisma, service };
}

async function rejection(
  promise: Promise<unknown>,
): Promise<{ message: string; field: string }> {
  const error: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(BadRequestException);
  return (error as BadRequestException).getResponse() as {
    message: string;
    field: string;
  };
}

const facetNames = (result: Awaited<ReturnType<SelectorService['search']>>) => ({
  numeric: result.facets.numeric.map((facet) => facet.attribute.name),
  options: result.facets.options.map((facet) => facet.attribute.name),
});

describe('SelectorService', () => {
  it('lists every candidate with facets when nothing is filtered', async () => {
    const { service } = setup();
    const result = await service.search({});
    expect(result.total).toBe(3);
    expect(result.items.map((item) => item.name)).toEqual([
      'CARBOXITE 101',
      'SUPERFLOW 80 FM',
      'Sin ficha',
    ]);
    expect(result.facets.tags[0]).toEqual({
      dimension: { id: 1, name: 'Industria' },
      tags: [
        { id: 10, name: 'Petroquímica y refinería', count: 2, selected: false },
        { id: 11, name: 'Siderurgia', count: 1, selected: false },
      ],
    });
    expect(result.facets.options).toEqual([
      {
        attribute: { id: 3, name: 'Liga' },
        options: [
          { id: 1, value: 'cerámica', count: 1, selected: false },
          { id: 2, value: 'hidráulica', count: 1, selected: false },
        ],
      },
    ]);
    expect(result.facets.numeric).toEqual([
      {
        attribute: { id: 29, name: 'Granulometría', unit: 'mm' },
        min: null,
        max: null,
        count: 0,
        missing: 3,
      },
      {
        attribute: { id: 17, name: TEMPERATURE.name, unit: 'ºC' },
        min: 1500,
        max: 1650,
        count: 2,
        missing: 1,
      },
    ]);
    expect(result.excludedForMissingData).toEqual([]);
  });

  it('filters by working temperature and shows the filtered values', async () => {
    const { service } = setup();
    const result = await service.search({
      numeric: [{ attributeId: TEMPERATURE.id, min: 1600 }],
      options: [{ attributeId: BOND.id, optionIds: [1, 2] }],
    });
    expect(result.total).toBe(1);
    expect(result.items[0]).toEqual({
      id: 1,
      name: 'CARBOXITE 101',
      code: 'P1',
      sector: { id: 2, name: 'Aglomerados' },
      category: { id: 5, name: 'Alta Alúmina' },
      currentRevision: { number: 1, date: '2021-05-11' },
      values: [
        {
          attributeId: TEMPERATURE.id,
          text: '1650',
          option: null,
          qualifier: 'EQ',
          min: '1650',
          max: '1650',
        },
        {
          attributeId: BOND.id,
          text: null,
          option: { id: 1, value: 'cerámica' },
          qualifier: null,
          min: null,
          max: null,
        },
      ],
      tags: [
        { id: 10, name: 'Petroquímica y refinería', dimensionId: 1 },
        { id: 30, name: 'Reductora', dimensionId: 3 },
      ],
    });
    // The product without a sheet also fails the bond filter, so it was not
    // dropped only for lacking a temperature.
    expect(result.excludedForMissingData).toEqual([
      { attributeId: TEMPERATURE.id, count: 0 },
    ]);
    expect(result.facets.options[0]!.options).toEqual([
      { id: 1, value: 'cerámica', count: 1, selected: true },
      { id: 2, value: 'hidráulica', count: 0, selected: true },
    ]);
  });

  it('counts products dropped only for lacking a temperature', async () => {
    const { service } = setup();
    const result = await service.search({
      numeric: [{ attributeId: TEMPERATURE.id, min: 1600 }],
    });
    expect(result.items.map((item) => item.id)).toEqual([1]);
    expect(result.excludedForMissingData).toEqual([
      { attributeId: TEMPERATURE.id, count: 1 },
    ]);
  });

  it('counts missing data within the other filters', async () => {
    const { service } = setup([
      ...PRODUCTS,
      product(4, 'Otra sin ficha', [11], null),
    ]);
    const all = await service.search({
      numeric: [{ attributeId: TEMPERATURE.id, min: 1600 }],
    });
    expect(all.excludedForMissingData[0]!.count).toBe(2);
    const petrochemical = await service.search({
      tagIds: [10],
      numeric: [{ attributeId: TEMPERATURE.id, min: 1600 }],
    });
    expect(petrochemical.excludedForMissingData[0]!.count).toBe(1);
    expect(petrochemical.items.map((item) => item.id)).toEqual([1]);
  });

  it('marks selected tags and keeps their dimension counts', async () => {
    const { service } = setup();
    const result = await service.search({ tagIds: [11] });
    expect(result.items.map((item) => item.id)).toEqual([2]);
    expect(result.facets.tags[0]!.tags).toEqual([
      { id: 10, name: 'Petroquímica y refinería', count: 2, selected: false },
      { id: 11, name: 'Siderurgia', count: 1, selected: true },
    ]);
    expect(result.facets.tags[1]!.tags[0]!.count).toBe(0);
  });

  it('neither shows nor counts an inactive tag of a product', async () => {
    const { service } = setup([
      product(1, 'CARBOXITE 101', [INACTIVE_TAG, 10], []),
    ]);
    const result = await service.search({});
    expect(result.items[0]!.tags).toEqual([
      { id: 10, name: 'Petroquímica y refinería', dimensionId: 1 },
    ]);
    const counted = result.facets.tags.flatMap((facet) =>
      facet.tags.map((tag) => tag.id),
    );
    expect(counted).not.toContain(INACTIVE_TAG);
  });

  it('does not count an inactive option of the current revision', async () => {
    const { service } = setup([
      product(1, 'Química', [], [
        value(BOND.id, { option: { id: 9, value: 'química' } }),
      ]),
      product(2, 'Cerámica', [], [value(BOND.id, { option: BOND.options[0]! })]),
    ]);
    const result = await service.search({});
    expect(result.facets.options[0]!.options).toEqual([
      { id: 1, value: 'cerámica', count: 1, selected: false },
      { id: 2, value: 'hidráulica', count: 0, selected: false },
    ]);
    const filtered = await service.search({
      options: [{ attributeId: BOND.id, optionIds: [1, 2] }],
    });
    expect(filtered.items.map((item) => item.id)).toEqual([2]);
  });

  it('judges the current revision only', async () => {
    // Rev. 2 dropped the temperature that Rev. 1 had.
    const { prisma, service } = setup([
      product(1, 'CARBOXITE 101', [], null, [
        revision(2, []),
        revision(1, [temperature('1650')]),
      ]),
    ]);
    const result = await service.search({
      numeric: [{ attributeId: TEMPERATURE.id, min: 1600 }],
    });
    expect(result.total).toBe(0);
    expect(result.excludedForMissingData[0]!.count).toBe(1);
    expect(result.facets.numeric[1]).toMatchObject({ count: 0, missing: 1 });
    const [{ select }] = prisma.product.findMany.mock.calls[0] as [
      { select: { revisions: unknown } },
    ];
    expect(select.revisions).toMatchObject({
      orderBy: { number: 'desc' },
      take: 1,
    });
  });

  it('narrows the candidates in the query', async () => {
    const { prisma, service } = setup();
    await service.search({
      search: 'carbo 101',
      sectorIds: [AGLOMERADOS],
      categoryIds: [5],
    });
    const [{ where }] = prisma.product.findMany.mock.calls[0] as [
      { where: Prisma.ProductWhereInput },
    ];
    expect(where).toMatchObject({
      isActive: true,
      categoryId: { in: [5] },
      category: {
        isActive: true,
        sectorId: { in: [AGLOMERADOS] },
        sector: { isActive: true },
      },
      AND: [
        { OR: [{ name: { contains: 'carbo' } }, { code: { contains: 'carbo' } }] },
        { OR: [{ name: { contains: '101' } }, { code: { contains: '101' } }] },
      ],
    });
  });

  it('treats empty sector and category lists as no filter', async () => {
    const { prisma, service } = setup();
    await service.search({ sectorIds: [], categoryIds: [] });
    const [{ where }] = prisma.product.findMany.mock.calls[0] as [
      { where: { categoryId?: unknown; category: { sectorId?: unknown } } },
    ];
    expect(where.categoryId).toBeUndefined();
    expect(where.category.sectorId).toBeUndefined();
    expect(prisma.sector.findMany).not.toHaveBeenCalled();
  });

  describe('pagination', () => {
    /** 205 products, P001…P205, already sorted by name like the query. */
    const many = () =>
      setup(
        Array.from({ length: 205 }, (_item, index) => {
          const number = String(index + 1).padStart(3, '0');
          return product(index + 1, `P${number}`, [10], []);
        }),
      );
    const ids = (result: { items: { id: number }[] }) =>
      result.items.map((item) => item.id);
    const range = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_v, index) => from + index);

    it('answers the first 20 by default, with the full total', async () => {
      const { service } = many();
      const result = await service.search({});
      expect(ids(result)).toEqual(range(1, 20));
      expect(result).toMatchObject({ total: 205, page: 1, pageSize: 20 });
    });

    it('slices the requested page', async () => {
      const { service } = many();
      const result = await service.search({ page: 2 });
      expect(ids(result)).toEqual(range(21, 40));
      expect(result).toMatchObject({ total: 205, page: 2, pageSize: 20 });
    });

    it.each([
      [50, 1, range(1, 50)],
      [50, 5, range(201, 205)],
      [100, 2, range(101, 200)],
      [100, 3, range(201, 205)],
    ])('uses pages of %i (page %i)', async (pageSize, page, expected) => {
      const { service } = many();
      const result = await service.search({ page, pageSize });
      expect(ids(result)).toEqual(expected);
      expect(result).toMatchObject({ total: 205, page, pageSize });
    });

    it('answers a page past the end empty, with the real total', async () => {
      const { service } = many();
      const result = await service.search({ page: 12 });
      expect(result.items).toEqual([]);
      expect(result).toMatchObject({ total: 205, page: 12, pageSize: 20 });
    });

    it('counts facets and missing data over every match', async () => {
      const { service } = many();
      const first = await service.search({ tagIds: [10] });
      const later = await service.search({ tagIds: [10], page: 3, pageSize: 50 });
      expect(later.total).toBe(first.total);
      expect(later.facets).toEqual(first.facets);
      expect(later.excludedForMissingData).toEqual(
        first.excludedForMissingData,
      );
      expect(later.facets.tags[0]!.tags[0]!.count).toBe(205);
    });

    describe('request validation', () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });
      const parse = (body: unknown) =>
        pipe.transform(body, { type: 'body', metatype: SelectorSearchDto });

      it.each([20, 50, 100])('accepts pages of %i', async (pageSize) => {
        await expect(parse({ page: 3, pageSize })).resolves.toMatchObject({
          page: 3,
          pageSize,
        });
      });

      it('leaves page and size out when omitted', async () => {
        const dto = (await parse({})) as SelectorSearchDto;
        expect(dto.page).toBeUndefined();
        expect(dto.pageSize).toBeUndefined();
      });

      it.each([
        ['a page size of 10', { pageSize: 10 }],
        ['a page size of 200', { pageSize: 200 }],
        ['a text page size', { pageSize: '20' }],
        ['page 0', { page: 0 }],
        ['a decimal page', { page: 1.5 }],
        ['a huge page', { page: 1_000_001 }],
      ])('rejects %s with 400', async (_name, body) => {
        const error: unknown = await parse(body).then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(error).toBeInstanceOf(BadRequestException);
      });

      it('explains the page sizes on offer', async () => {
        const error = (await parse({ pageSize: 10 }).catch(
          (reason: unknown) => reason,
        )) as BadRequestException;
        expect(error.getResponse()).toMatchObject({
          message: ['El tamaño de página debe ser 20, 50 o 100.'],
        });
      });
    });
  });

  describe('facets of the selected sectors', () => {
    it('offers the attributes of every active template by default', async () => {
      const { service } = setup();
      expect(facetNames(await service.search({}))).toEqual({
        numeric: ['Granulometría', TEMPERATURE.name],
        options: ['Liga'],
      });
    });

    it('offers only the templates of the selected sectors', async () => {
      const { service } = setup();
      expect(
        facetNames(await service.search({ sectorIds: [MONOLITICOS] })),
      ).toEqual({ numeric: ['Granulometría', TEMPERATURE.name], options: [] });
    });

    it('uses the sectors of the selected categories', async () => {
      const { service } = setup();
      expect(facetNames(await service.search({ categoryIds: [5] }))).toEqual({
        numeric: [TEMPERATURE.name],
        options: ['Liga'],
      });
    });

    it('intersects selected sectors and categories', async () => {
      const { service } = setup();
      expect(
        facetNames(
          await service.search({ sectorIds: [MONOLITICOS], categoryIds: [5] }),
        ),
      ).toEqual({ numeric: [], options: [] });
    });

    it('rejects a filter outside the selected templates', async () => {
      const { service } = setup();
      const response = await rejection(
        service.search({
          sectorIds: [MONOLITICOS],
          options: [{ attributeId: BOND.id, optionIds: [1] }],
        }),
      );
      expect(response.field).toBe('options.0.attributeId');
    });
  });

  describe('validation', () => {
    const cases: [string, SelectorSearchDto, string][] = [
      ['an unknown tag', { tagIds: [99] }, 'tagIds'],
      ['an unknown sector', { sectorIds: [AGLOMERADOS, 999] }, 'sectorIds'],
      ['an inactive sector', { sectorIds: [INACTIVE_SECTOR] }, 'sectorIds'],
      ['an unknown category', { categoryIds: [999] }, 'categoryIds'],
      [
        'an inactive category',
        { categoryIds: [5, INACTIVE_CATEGORY] },
        'categoryIds',
      ],
      [
        'an unknown attribute',
        { numeric: [{ attributeId: 99, min: 1 }] },
        'numeric.0.attributeId',
      ],
      [
        'an attribute in no active template',
        { numeric: [{ attributeId: PERMEABILITY.id, min: 1 }] },
        'numeric.0.attributeId',
      ],
      [
        'an OPTION attribute as a numeric filter',
        { numeric: [{ attributeId: BOND.id, min: 1 }] },
        'numeric.0.attributeId',
      ],
      [
        'a NUMBER attribute as an option filter',
        { options: [{ attributeId: TEMPERATURE.id, optionIds: [1] }] },
        'options.0.attributeId',
      ],
      [
        'an attribute filtered twice',
        {
          numeric: [
            { attributeId: TEMPERATURE.id, min: 1 },
            { attributeId: TEMPERATURE.id, max: 2 },
          ],
        },
        'numeric.1.attributeId',
      ],
      [
        'a numeric filter without bounds',
        { numeric: [{ attributeId: TEMPERATURE.id }] },
        'numeric.0',
      ],
      [
        'a numeric filter with null bounds',
        {
          numeric: [
            { attributeId: GRAIN.id, max: 6 },
            { attributeId: TEMPERATURE.id, min: null, max: null },
          ],
        },
        'numeric.1',
      ],
      [
        'reversed bounds',
        { numeric: [{ attributeId: TEMPERATURE.id, min: 2, max: 1 }] },
        'numeric.0.min',
      ],
      [
        'an option of another attribute',
        { options: [{ attributeId: BOND.id, optionIds: [1, 9] }] },
        'options.0.optionIds',
      ],
    ];

    it.each(cases)('rejects %s', async (_name, dto, field) => {
      const { prisma, service } = setup();
      const response = await rejection(service.search(dto));
      expect(response.field).toBe(field);
      expect(prisma.product.findMany).not.toHaveBeenCalled();
    });

    it('accepts a single open bound', async () => {
      const { service } = setup();
      await expect(
        service.search({
          numeric: [{ attributeId: TEMPERATURE.id, min: null, max: 1600 }],
        }),
      ).resolves.toMatchObject({ total: 1 });
    });

    it('only offers active, filterable attributes of active sectors', async () => {
      const { prisma, service } = setup();
      await service.search({ sectorIds: [AGLOMERADOS] });
      expect(prisma.attribute.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            isActive: true,
            filterable: true,
            sectors: {
              some: {
                sector: { isActive: true, id: { in: [AGLOMERADOS] } },
              },
            },
          }) as unknown,
        }),
      );
    });
  });
});
