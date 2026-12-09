import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The classification migration seeds the initial dimensions and tags and the
 * tags of the two sample products. Every insert joins by name, so a typo
 * would silently insert nothing; these checks catch it before deploying.
 */
describe('seeded classification tags', () => {
  const sql = readFileSync(
    join(
      __dirname,
      '../prisma/migrations/20261208000000_catalog_classification_tags/migration.sql',
    ),
    'utf8',
  );

  /** Rows of the seed between the given insert and the next one. */
  function seedRows(table: string): string[][] {
    const start = sql.indexOf(`INSERT INTO \`${table}\``);
    expect(start).toBeGreaterThan(-1);
    const end = sql.indexOf('INSERT INTO', start + 1);
    const block = sql.slice(start, end === -1 ? undefined : end);
    return block
      .split('\n')
      .filter((line) => /^\s+(UNION ALL )?SELECT '/.test(line))
      .map((line) =>
        [...line.matchAll(/'([^']*)'|\b(\d+)\b(?=\s*(?:AS|$|,))/g)].map(
          (match) => match[1] ?? match[2]!,
        ),
      );
  }

  const dimensions = seedRows('TagDimension');
  const tags = seedRows('Tag');
  const productTags = seedRows('ProductTag');

  it('seeds the five dimensions in order', () => {
    expect(dimensions).toEqual([
      ['Industria', '1'],
      ['Aplicación o equipo', '2'],
      ['Atmósfera', '3'],
      ['Contacto con', '4'],
      ['Exigencias', '5'],
    ]);
  });

  it('seeds every tag in a known dimension with contiguous positions', () => {
    const counts = new Map<string, number>();
    for (const [dimension, name, position] of tags) {
      expect(dimensions.map(([d]) => d)).toContain(dimension);
      expect(name).toBeTruthy();
      const next = (counts.get(dimension!) ?? 0) + 1;
      expect(position).toBe(String(next));
      counts.set(dimension!, next);
    }
    expect(Object.fromEntries(counts)).toEqual({
      Industria: 10,
      'Aplicación o equipo': 12,
      Atmósfera: 7,
      'Contacto con': 7,
      Exigencias: 4,
    });
    const keys = tags.map(([dimension, name]) => `${dimension}/${name}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('tags the sample products with seeded tags only', () => {
    const known = new Set(
      tags.map(([dimension, name]) => `${dimension}/${name}`),
    );
    for (const [, dimension, tag] of productTags) {
      expect(known).toContain(`${dimension}/${tag}`);
    }
    expect(productTags.filter(([code]) => code === 'A023')).toHaveLength(7);
    expect(productTags.filter(([code]) => code === 'M584')).toEqual([
      ['M584', 'Aplicación o equipo', 'Reparaciones y mantenimiento'],
    ]);
  });
});
