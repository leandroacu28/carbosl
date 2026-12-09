import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseNumericValue } from '../src/modules/catalog/numeric-value';

/**
 * The products migration seeds the two sample sheets with bounds written by
 * hand. They must be what the parser produces for the printed text, or the
 * selector would treat the seeded products differently from new ones.
 */
describe('seeded sample sheets', () => {
  const sql = readFileSync(
    join(
      __dirname,
      '../prisma/migrations/20261207000000_catalog_products_sheets/migration.sql',
    ),
    'utf8',
  );

  /** String, number and NULL literals of a seed row, in order. */
  function literals(line: string): (string | number | null)[] {
    const values: (string | number | null)[] = [];
    const pattern = /'((?:[^']|'')*)'|NULL|(-?\d+)/g;
    for (const match of line.replace(/^\s*UNION ALL SELECT /, '').matchAll(pattern)) {
      if (match[1] !== undefined) {
        values.push(match[1].replace(/''/g, "'"));
      } else if (match[2] !== undefined) {
        values.push(Number(match[2]));
      } else {
        values.push(null);
      }
    }
    return values;
  }

  const rows = sql
    .split('\n')
    .filter((line) => line.startsWith('    UNION ALL SELECT '))
    .map(literals)
    .filter((row) => row.length === 8);
  // code, attribute, text, option, qualifier, min, max, condition
  const values = rows.filter((row) => typeof row[2] !== 'number');
  // code, attribute, position, temperature, text, qualifier, min, max
  const points = rows.filter((row) => typeof row[2] === 'number');

  it('seeds every value of both sheets', () => {
    const count = (code: string) => values.filter((row) => row[0] === code).length;
    // As many values as attributes in each sector template.
    expect(count('A023')).toBe(28);
    expect(count('M584')).toBe(25);
    expect(points).toHaveLength(9);
  });

  it('stores Granulometría as the grain-size range', () => {
    // The sheet prints "-6 mm": grains of 6 mm or smaller, not the number -6.
    const row = values.find((r) => r[0] === 'M584' && r[1] === 'Granulometría');
    expect(row?.slice(2, 7)).toEqual(['0 - 6', null, 'RANGE', '0', '6']);
  });

  it('stores numeric values as the parser reads them', () => {
    const numeric = values.filter((row) => row[4] !== null);
    expect(numeric.length).toBeGreaterThan(30);
    for (const [, attribute, text, , qualifier, min, max] of numeric) {
      expect({ attribute, ...parseNumericValue(text as string) }).toEqual({
        attribute,
        qualifier,
        min,
        max,
      });
    }
  });

  it('stores series points as the parser reads them', () => {
    for (const [, attribute, , , text, qualifier, min, max] of points) {
      expect({ attribute, ...parseNumericValue(text as string) }).toEqual({
        attribute,
        qualifier,
        min,
        max,
      });
    }
  });
});
