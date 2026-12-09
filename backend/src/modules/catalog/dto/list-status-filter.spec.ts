import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListAttributesDto } from './attribute.dto';
import { ListCategoriesDto } from './category.dto';
import { ListProductsDto } from './product.dto';
import { ListSectorsDto } from './sector.dto';
import { ListTagsDto } from './tag.dto';

const LISTS = [
  ['sectors', ListSectorsDto],
  ['categories', ListCategoriesDto],
  ['attributes', ListAttributesDto],
  ['products', ListProductsDto],
  ['tags', ListTagsDto],
] as const;

async function parse(
  dto: (typeof LISTS)[number][1],
  query: Record<string, unknown>,
) {
  const instance = plainToInstance(dto, query) as { isActive?: boolean };
  const errors = await validate(instance);
  return { instance, errors };
}

describe.each(LISTS)('%s list status filter', (_name, dto) => {
  it.each([
    ['true', true],
    ['false', false],
  ])('parses isActive=%s', async (raw, expected) => {
    const { instance, errors } = await parse(dto, { isActive: raw });
    expect(errors).toEqual([]);
    expect(instance.isActive).toBe(expected);
  });

  it('leaves the filter out when omitted', async () => {
    const { instance, errors } = await parse(dto, {});
    expect(errors).toEqual([]);
    expect(instance.isActive).toBeUndefined();
  });

  it.each(['yes', '1', '', 'TRUE'])('rejects isActive=%j', async (raw) => {
    const { errors } = await parse(dto, { isActive: raw });
    expect(errors.map(({ property }) => property)).toEqual(['isActive']);
    expect(errors[0]?.constraints).toEqual({
      isBoolean: 'El filtro de estado debe ser true o false.',
    });
  });
});
