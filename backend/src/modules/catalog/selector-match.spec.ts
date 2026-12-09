import {
  countExcludedForMissingData,
  countOptions,
  countTags,
  isUsable,
  matches,
  overlaps,
  summarizeNumeric,
  type Candidate,
  type Criteria,
  type NumericBounds,
} from './selector-match';

const TEMPERATURE = 10;
const DENSITY = 11;
const BOND = 20;
const INDUSTRY = 1;
const ATMOSPHERE = 2;
// Tags: 101 Petroquímica, 102 Siderurgia (Industria); 201 Oxidante,
// 202 Reductora (Atmósfera).

const eq = (value: number): NumericBounds => ({
  qualifier: 'EQ',
  min: value,
  max: value,
});

function candidate(
  id: number,
  {
    tags = [],
    numbers = {},
    options = {},
  }: {
    tags?: number[];
    numbers?: Record<number, NumericBounds>;
    options?: Record<number, number>;
  } = {},
): Candidate {
  return {
    id,
    tagIds: new Set(tags),
    numbers: new Map(
      Object.entries(numbers).map(([key, value]) => [Number(key), value]),
    ),
    options: new Map(
      Object.entries(options).map(([key, value]) => [Number(key), value]),
    ),
  };
}

function criteria({
  tags = {},
  numeric = [],
  options = {},
}: {
  tags?: Record<number, number[]>;
  numeric?: Criteria['numeric'];
  options?: Record<number, number[]>;
} = {}): Criteria {
  return {
    tags: new Map(
      Object.entries(tags).map(([key, ids]) => [Number(key), new Set(ids)]),
    ),
    numeric,
    options: new Map(
      Object.entries(options).map(([key, ids]) => [Number(key), new Set(ids)]),
    ),
  };
}

describe('overlaps', () => {
  it('treats EQ as a point', () => {
    expect(overlaps(eq(1650), { min: 1600 })).toBe(true);
    expect(overlaps(eq(1600), { min: 1600 })).toBe(true);
    expect(overlaps(eq(1550), { min: 1600 })).toBe(false);
    expect(overlaps(eq(2.5), { min: 2, max: 3 })).toBe(true);
    expect(overlaps(eq(3.1), { min: 2, max: 3 })).toBe(false);
  });

  it('treats RANGE as a closed interval', () => {
    const range: NumericBounds = { qualifier: 'RANGE', min: 5, max: 6.5 };
    expect(overlaps(range, { min: 6 })).toBe(true);
    expect(overlaps(range, { min: 6.5 })).toBe(true);
    expect(overlaps(range, { min: 7 })).toBe(false);
    expect(overlaps(range, { max: 5 })).toBe(true);
    expect(overlaps(range, { max: 4.9 })).toBe(false);
    expect(overlaps(range, { min: 4, max: 5.2 })).toBe(true);
  });

  it('treats GT as open above the bound', () => {
    const above: NumericBounds = { qualifier: 'GT', min: 99, max: null };
    expect(overlaps(above, { min: 99.5 })).toBe(true);
    expect(overlaps(above, { min: 1000 })).toBe(true);
    expect(overlaps(above, { max: 100 })).toBe(true);
    // (99, ∞) never reaches 99.
    expect(overlaps(above, { max: 99 })).toBe(false);
    expect(overlaps(above, { max: 50 })).toBe(false);
  });

  it('treats LT as open below the bound', () => {
    const below: NumericBounds = { qualifier: 'LT', min: null, max: 0.5 };
    expect(overlaps(below, { max: 0.1 })).toBe(true);
    expect(overlaps(below, { min: 0.4 })).toBe(true);
    expect(overlaps(below, { min: 0.5 })).toBe(false);
    expect(overlaps(below, { min: 1 })).toBe(false);
  });

  it('decides boundary equality by the qualifier', () => {
    // GT 1700 is (1700, ∞): a filter up to exactly 1700 excludes it.
    expect(overlaps({ qualifier: 'GT', min: 1700, max: null }, { max: 1700 })).toBe(
      false,
    );
    expect(overlaps({ qualifier: 'GT', min: 1700, max: null }, { min: 1700 })).toBe(
      true,
    );
    // LT 0.5 is (−∞, 0.5): a filter from exactly 0.5 excludes it.
    expect(overlaps({ qualifier: 'LT', min: null, max: 0.5 }, { min: 0.5 })).toBe(
      false,
    );
    expect(overlaps({ qualifier: 'LT', min: null, max: 0.5 }, { max: 0.5 })).toBe(
      true,
    );
    // A closed RANGE touching the filter at exactly one end matches.
    const range: NumericBounds = { qualifier: 'RANGE', min: 0, max: 6 };
    expect(overlaps(range, { min: 6, max: 10 })).toBe(true);
    expect(overlaps(range, { min: -3, max: 0 })).toBe(true);
    expect(overlaps(range, { min: 6.0001, max: 10 })).toBe(false);
    // EQ on the edge of the filter matches.
    expect(overlaps(eq(1600), { min: 1500, max: 1600 })).toBe(true);
  });

  it('never matches a value that is missing or does not apply', () => {
    expect(overlaps(undefined, {})).toBe(false);
    expect(
      overlaps({ qualifier: 'NOT_APPLICABLE', min: null, max: null }, {}),
    ).toBe(false);
  });

  it('matches any usable value without bounds', () => {
    expect(overlaps(eq(-3), {})).toBe(true);
  });
});

describe('isUsable', () => {
  it('requires a value with a bound', () => {
    expect(isUsable(eq(0))).toBe(true);
    expect(isUsable(undefined)).toBe(false);
    expect(isUsable({ qualifier: 'NOT_APPLICABLE', min: null, max: null })).toBe(
      false,
    );
    expect(isUsable({ qualifier: 'EQ', min: null, max: null })).toBe(false);
  });
});

describe('matches', () => {
  const product = candidate(1, {
    tags: [101, 201],
    numbers: { [TEMPERATURE]: eq(1650) },
    options: { [BOND]: 7 },
  });

  it('matches everything without filters', () => {
    expect(matches(candidate(2), criteria())).toBe(true);
  });

  it('ORs tags within a dimension', () => {
    expect(matches(product, criteria({ tags: { [INDUSTRY]: [101, 102] } }))).toBe(
      true,
    );
    expect(matches(product, criteria({ tags: { [INDUSTRY]: [102] } }))).toBe(
      false,
    );
  });

  it('ANDs tags across dimensions', () => {
    expect(
      matches(
        product,
        criteria({ tags: { [INDUSTRY]: [101], [ATMOSPHERE]: [201] } }),
      ),
    ).toBe(true);
    expect(
      matches(
        product,
        criteria({ tags: { [INDUSTRY]: [101], [ATMOSPHERE]: [202] } }),
      ),
    ).toBe(false);
  });

  it('ignores empty selections', () => {
    expect(matches(product, criteria({ tags: { [INDUSTRY]: [] } }))).toBe(true);
    expect(matches(product, criteria({ options: { [BOND]: [] } }))).toBe(true);
  });

  it('ORs options within an attribute and needs a chosen option', () => {
    expect(matches(product, criteria({ options: { [BOND]: [6, 7] } }))).toBe(
      true,
    );
    expect(matches(product, criteria({ options: { [BOND]: [6] } }))).toBe(false);
    expect(
      matches(candidate(2), criteria({ options: { [BOND]: [7] } })),
    ).toBe(false);
  });

  it('ANDs numeric filters', () => {
    const filters = criteria({
      numeric: [
        { attributeId: TEMPERATURE, min: 1600 },
        { attributeId: DENSITY, min: 2 },
      ],
    });
    expect(matches(product, filters)).toBe(false);
    expect(
      matches(
        candidate(2, {
          numbers: { [TEMPERATURE]: eq(1700), [DENSITY]: eq(2.9) },
        }),
        filters,
      ),
    ).toBe(true);
  });

  it('skips only the excluded filter', () => {
    const filters = criteria({
      tags: { [INDUSTRY]: [102], [ATMOSPHERE]: [201] },
      numeric: [{ attributeId: TEMPERATURE, min: 1700 }],
      options: { [BOND]: [6] },
    });
    expect(matches(product, filters, { kind: 'tags', dimensionId: INDUSTRY })).toBe(
      false,
    );
    const onlyIndustry = criteria({ tags: { [INDUSTRY]: [102] } });
    expect(
      matches(product, onlyIndustry, { kind: 'tags', dimensionId: INDUSTRY }),
    ).toBe(true);
    const onlyTemperature = criteria({
      numeric: [{ attributeId: TEMPERATURE, min: 1700 }],
    });
    expect(
      matches(product, onlyTemperature, {
        kind: 'numeric',
        attributeId: TEMPERATURE,
      }),
    ).toBe(true);
    const onlyBond = criteria({ options: { [BOND]: [6] } });
    expect(
      matches(product, onlyBond, { kind: 'option', attributeId: BOND }),
    ).toBe(true);
  });
});

describe('facet counts', () => {
  const catalog = [
    candidate(1, {
      tags: [101, 201],
      numbers: { [TEMPERATURE]: eq(1650) },
      options: { [BOND]: 7 },
    }),
    candidate(2, {
      tags: [101, 202],
      numbers: { [TEMPERATURE]: eq(1500) },
      options: { [BOND]: 6 },
    }),
    candidate(3, {
      tags: [102, 202],
      numbers: { [TEMPERATURE]: { qualifier: 'GT', min: 1700, max: null } },
      options: { [BOND]: 7 },
    }),
    candidate(4, {
      tags: [102],
      numbers: {
        [TEMPERATURE]: { qualifier: 'NOT_APPLICABLE', min: null, max: null },
      },
    }),
    candidate(5, { tags: [101] }),
  ];

  it('counts tags without their own dimension filter', () => {
    const filters = criteria({ tags: { [INDUSTRY]: [101] } });
    // Selecting Petroquímica still shows how many Siderurgia would give.
    expect(countTags(catalog, filters, INDUSTRY, [101, 102])).toEqual(
      new Map([
        [101, 3],
        [102, 2],
      ]),
    );
    // Other dimensions are counted within the selection.
    expect(countTags(catalog, filters, ATMOSPHERE, [201, 202])).toEqual(
      new Map([
        [201, 1],
        [202, 1],
      ]),
    );
  });

  it('applies the other facets to tag counts', () => {
    const filters = criteria({
      tags: { [INDUSTRY]: [101] },
      numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
    });
    expect(countTags(catalog, filters, INDUSTRY, [101, 102])).toEqual(
      new Map([
        [101, 1],
        [102, 1],
      ]),
    );
  });

  it('ignores tags outside the dimension', () => {
    expect(countTags(catalog, criteria(), INDUSTRY, [101])).toEqual(
      new Map([[101, 3]]),
    );
  });

  it('counts options without their own filter', () => {
    const filters = criteria({
      options: { [BOND]: [7] },
      tags: { [INDUSTRY]: [101] },
    });
    expect(countOptions(catalog, filters, BOND, [6, 7])).toEqual(
      new Map([
        [6, 1],
        [7, 1],
      ]),
    );
  });

  it('summarizes numeric values without their own filter', () => {
    const filters = criteria({
      numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
    });
    expect(summarizeNumeric(catalog, filters, TEMPERATURE)).toEqual({
      min: 1500,
      max: 1700,
      count: 3,
      missing: 2,
    });
    expect(
      summarizeNumeric(
        catalog,
        criteria({ tags: { [INDUSTRY]: [102] } }),
        TEMPERATURE,
      ),
    ).toEqual({ min: 1700, max: 1700, count: 1, missing: 1 });
  });

  it('summarizes nothing when no value is usable', () => {
    expect(summarizeNumeric(catalog, criteria(), DENSITY)).toEqual({
      min: null,
      max: null,
      count: 0,
      missing: 5,
    });
  });

  it('counts the products dropped only for missing data', () => {
    const filters = criteria({
      numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
    });
    expect(countExcludedForMissingData(catalog, filters, TEMPERATURE)).toBe(2);
    const narrowed = criteria({
      tags: { [INDUSTRY]: [101] },
      numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
    });
    expect(countExcludedForMissingData(catalog, narrowed, TEMPERATURE)).toBe(1);
  });

  it('selects the matching products', () => {
    const filters = criteria({
      tags: { [INDUSTRY]: [101, 102] },
      numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
    });
    expect(
      catalog.filter((item) => matches(item, filters)).map((item) => item.id),
    ).toEqual([1, 3]);
  });
});
