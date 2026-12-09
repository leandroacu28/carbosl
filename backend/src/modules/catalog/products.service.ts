import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttributeValueType, Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { isValidId } from '../../common/ids';
import type { Page } from '../../common/page-query.dto';
import { escapeLike, searchTerms } from '../../common/search';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AUDIT_REFERENCES,
  AUDIT_USER,
  duplicateIndex,
  isDuplicate,
  isMissingReference,
} from './catalog-errors';
import {
  MAX_REVISION_NUMBER,
  type CreateProductDto,
  type ListProductsDto,
  type NewRevisionDto,
  type SaveRevisionDto,
  type SheetValueDto,
  type UpdateProductDto,
} from './dto/product.dto';
import type { SetProductTagsDto } from './dto/tag.dto';
import { NumericValueError, parseNumericValue } from './numeric-value';

type Transaction = Prisma.TransactionClient;

/** See SectorTemplatesService: reads after the lock see committed changes. */
const LOCKED_WRITE = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
};

const PRODUCT_SELECT = {
  id: true,
  name: true,
  code: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  category: {
    select: {
      id: true,
      name: true,
      sector: { select: { id: true, name: true } },
    },
  },
  ...AUDIT_REFERENCES,
  revisions: {
    select: { number: true, date: true },
    orderBy: { number: 'desc' },
    take: 1,
  },
} as const satisfies Prisma.ProductSelect;

/**
 * A single product: the row plus the names of its creator and last editor.
 * The list keeps the lighter references.
 */
const PRODUCT_DETAIL_SELECT = {
  ...PRODUCT_SELECT,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.ProductSelect;

const REVISION_SELECT = {
  id: true,
  number: true,
  date: true,
  detail: true,
  createdAt: true,
  updatedAt: true,
  // By name: the sheet view shows who created and last edited each revision.
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.SheetRevisionSelect;

const BOUNDS = {
  qualifier: true,
  minValue: true,
  maxValue: true,
} as const;

const VALUE_SELECT = {
  text: true,
  condition: true,
  ...BOUNDS,
  option: { select: { id: true, value: true } },
  attribute: {
    select: { id: true, name: true, unit: true, block: true, valueType: true },
  },
  points: {
    select: { position: true, temperature: true, text: true, ...BOUNDS },
    orderBy: { position: 'asc' },
  },
} as const satisfies Prisma.SheetValueSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_SELECT }>;
type ProductDetailRow = Prisma.ProductGetPayload<{
  select: typeof PRODUCT_DETAIL_SELECT;
}>;
type RevisionRow = Prisma.SheetRevisionGetPayload<{
  select: typeof REVISION_SELECT;
}>;
type ValueRow = Prisma.SheetValueGetPayload<{ select: typeof VALUE_SELECT }>;

export interface RevisionSummary extends Omit<RevisionRow, 'date'> {
  /** YYYY-MM-DD. */
  date: string;
  /** The highest number is the current revision; only it can be edited. */
  isCurrent: boolean;
}

export interface SheetValueView extends Omit<
  ValueRow,
  'minValue' | 'maxValue' | 'points'
> {
  /** Order in the sector template; null if no longer part of it. */
  position: number | null;
  minValue: string | null;
  maxValue: string | null;
  points: (Omit<ValueRow['points'][number], 'minValue' | 'maxValue'> & {
    minValue: string | null;
    maxValue: string | null;
  })[];
}

export interface RevisionView extends RevisionSummary {
  values: SheetValueView[];
}

type WithCurrentRevision<Row extends ProductRow> = Omit<Row, 'revisions'> & {
  currentRevision: { number: number; date: string } | null;
};

export type ProductSummary = WithCurrentRevision<ProductRow>;

/** Tags of a product within one dimension, in display order. */
export interface ProductTagGroup {
  dimension: { id: number; name: string; isActive: boolean };
  tags: { id: number; name: string; isActive: boolean }[];
}

/** A single product: creator and last editor come by name. */
export interface ProductView extends WithCurrentRevision<ProductDetailRow> {
  revision: RevisionView | null;
  /** Grouped by dimension, in display order. */
  tags: ProductTagGroup[];
}

/** Value ready to be written, with its series points. */
type ValueData = Omit<
  Prisma.SheetValueUncheckedCreateWithoutRevisionInput,
  'points'
> & {
  points?: { create: Prisma.SeriesPointUncheckedCreateWithoutValueInput[] };
};

interface TemplateEntry {
  required: boolean;
  attribute: {
    id: number;
    name: string;
    valueType: AttributeValueType;
    options: { id: number }[];
  };
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    page,
    pageSize,
    search,
    categoryId,
    sectorId,
    tagIds = [],
    isActive,
  }: ListProductsDto): Promise<Page<ProductSummary>> {
    const where: Prisma.ProductWhereInput = {
      categoryId,
      isActive,
      category: sectorId === undefined ? undefined : { sectorId },
      AND: [
        // Every word must match the name or the code.
        ...searchTerms(search).map((term): Prisma.ProductWhereInput => {
          const contains = escapeLike(term);
          return { OR: [{ name: { contains } }, { code: { contains } }] };
        }),
        // The product must have every tag.
        ...[...new Set(tagIds)].map((tagId): Prisma.ProductWhereInput => ({
          tags: { some: { tagId } },
        })),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: PRODUCT_SELECT,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { items: rows.map(toSummary), total, page, pageSize };
  }

  /** The product with its current revision. */
  async get(id: number): Promise<ProductView> {
    const product = await this.findProduct(id);
    const current = product.revisions[0];
    const [revision, tags] = await Promise.all([
      current ? this.loadRevision(id, current.number, product) : null,
      this.loadTags(id),
    ]);
    return { ...toSummary(product), revision, tags };
  }

  async listRevisions(id: number): Promise<RevisionSummary[]> {
    await this.findProduct(id);
    const revisions = await this.prisma.sheetRevision.findMany({
      where: { productId: id },
      select: REVISION_SELECT,
      orderBy: { number: 'desc' },
    });
    return revisions.map((revision, index) =>
      toRevisionSummary(revision, index === 0),
    );
  }

  async getRevision(id: number, number: number): Promise<RevisionView> {
    const product = await this.findProduct(id);
    return this.loadRevision(id, number, product);
  }

  async create(actor: AuthUser, dto: CreateProductDto): Promise<ProductView> {
    const date = parseDate(dto.revision.date);
    const id = await mapErrors(() =>
      this.prisma.$transaction(async (tx) => {
        const sectorId = await categorySector(tx, dto.categoryId);
        const values = await buildValues(tx, sectorId, dto.revision.values);
        const product = await tx.product.create({
          data: {
            name: dto.name,
            code: dto.code,
            categoryId: dto.categoryId,
            isActive: dto.isActive ?? true,
            creatorUserId: actor.id,
            revisions: {
              create: {
                number: dto.revision.number,
                date,
                detail: toDetail(dto.revision.detail),
                creatorUserId: actor.id,
                values: { create: values },
              },
            },
          },
          select: { id: true },
        });
        return product.id;
      }, LOCKED_WRITE),
    );
    return this.get(id);
  }

  async update(
    actor: AuthUser,
    id: number,
    dto: UpdateProductDto,
  ): Promise<ProductView> {
    const current = await this.findProduct(id);
    if (Object.values(dto).every((value) => value === undefined)) {
      return this.get(id);
    }
    await mapErrors(() =>
      this.prisma.$transaction(async (tx) => {
        await lockProduct(tx, id);
        if (dto.categoryId !== undefined) {
          const sectorId = await categorySector(tx, dto.categoryId);
          // The sheet follows the template of the sector.
          if (sectorId !== current.category.sector.id) {
            throw new BadRequestException({
              message:
                'La categoría debe pertenecer al mismo sector, porque la ficha técnica sigue la plantilla del sector.',
              field: 'categoryId',
            });
          }
        }
        await tx.product.update({
          where: { id },
          data: {
            name: dto.name,
            code: dto.code,
            categoryId: dto.categoryId,
            isActive: dto.isActive,
            updaterUserId: actor.id,
          },
          select: { id: true },
        });
      }, LOCKED_WRITE),
    );
    return this.get(id);
  }

  /** Replaces the date and values of the current revision. */
  async saveRevision(
    actor: AuthUser,
    id: number,
    number: number,
    dto: SaveRevisionDto,
  ): Promise<RevisionView> {
    const date = parseDate(dto.date);
    await this.findProduct(id);
    await mapErrors(() =>
      this.prisma.$transaction(async (tx) => {
        const { sectorId } = await lockProduct(tx, id);
        const revision = await currentRevision(tx, id);
        if (!revision || revision.number !== number) {
          await assertRevisionExists(tx, id, number);
          throw new ConflictException({
            message: `Solo se puede modificar la revisión vigente (Rev. ${revision?.number}). Las anteriores se conservan como registro histórico.`,
            field: 'number',
          });
        }
        const detail = toDetail(dto.detail);
        // Legacy revisions (created before the field, detail null) may stay
        // without detail; only erasing an existing detail is checked.
        if (detail === null && revision.detail !== null) {
          await assertDetailCanBeCleared(tx, id, revision.number);
        }
        const values = await buildValues(tx, sectorId, dto.values);
        await tx.sheetValue.deleteMany({ where: { revisionId: revision.id } });
        await tx.sheetRevision.update({
          where: { id: revision.id },
          data: {
            date,
            detail,
            updaterUserId: actor.id,
            values: { create: values },
          },
          select: { id: true },
        });
      }, LOCKED_WRITE),
    );
    return this.getRevision(id, number);
  }

  /**
   * Starts a revision as a copy of the current one, which is frozen from then
   * on. Values of attributes no longer in the sector template are left out.
   *
   * The copy is not validated on purpose: if the template gained a required
   * attribute or an option was deactivated, the user fixes it in the new
   * revision, and saving it (saveRevision) validates everything.
   */
  async createRevision(
    actor: AuthUser,
    id: number,
    dto: NewRevisionDto,
  ): Promise<RevisionView> {
    const date = parseDate(dto.date);
    await this.findProduct(id);
    await mapErrors(() =>
      this.prisma.$transaction(async (tx) => {
        const { sectorId } = await lockProduct(tx, id);
        const latest = await currentRevision(tx, id);
        if (latest && dto.number <= latest.number) {
          throw new BadRequestException({
            message: `El número debe ser mayor que el de la revisión vigente (Rev. ${latest.number}).`,
            field: 'number',
          });
        }
        const template = await tx.sectorAttribute.findMany({
          where: { sectorId },
          select: { attributeId: true },
        });
        const inTemplate = new Set(template.map((row) => row.attributeId));
        const values = latest
          ? await tx.sheetValue.findMany({
              where: { revisionId: latest.id },
              select: {
                attributeId: true,
                text: true,
                optionId: true,
                condition: true,
                ...BOUNDS,
                points: {
                  select: {
                    position: true,
                    temperature: true,
                    text: true,
                    ...BOUNDS,
                  },
                  orderBy: { position: 'asc' },
                },
              },
            })
          : [];
        await tx.sheetRevision.create({
          data: {
            productId: id,
            number: dto.number,
            date,
            detail: dto.detail,
            creatorUserId: actor.id,
            values: {
              create: values
                .filter((value) => inTemplate.has(value.attributeId))
                .map(({ points, ...value }) => ({
                  ...value,
                  points: { create: points },
                })),
            },
          },
          select: { id: true },
        });
      }, LOCKED_WRITE),
    );
    return this.getRevision(id, dto.number);
  }

  /**
   * Replaces the tags of the product. Tags being added must be active, as
   * must their dimension; tags it already has stay even if inactive.
   */
  async setTags(
    actor: AuthUser,
    id: number,
    dto: SetProductTagsDto,
  ): Promise<ProductView> {
    await this.findProduct(id);
    const requested = [...new Set(dto.tagIds)];
    await mapErrors(() =>
      this.prisma.$transaction(async (tx) => {
        await lockProduct(tx, id);
        const current = await tx.productTag.findMany({
          where: { productId: id },
          select: { tagId: true },
        });
        const has = new Set(current.map((row) => row.tagId));
        const added = requested.filter((tagId) => !has.has(tagId));
        const removed = [...has].filter((tagId) => !requested.includes(tagId));
        if (added.length > 0) {
          const tags = await lockTags(tx, added);
          if (tags.length !== added.length) {
            throw invalidTags(
              'Alguna de las etiquetas seleccionadas no existe.',
            );
          }
          if (tags.some((tag) => !tag.isActive || !tag.dimensionActive)) {
            throw invalidTags('No se pueden asignar etiquetas inactivas.');
          }
          await tx.productTag.createMany({
            data: added.map((tagId) => ({
              productId: id,
              tagId,
              creatorUserId: actor.id,
            })),
          });
        }
        if (removed.length > 0) {
          await tx.productTag.deleteMany({
            where: { productId: id, tagId: { in: removed } },
          });
        }
        if (added.length > 0 || removed.length > 0) {
          await tx.product.update({
            where: { id },
            data: { updaterUserId: actor.id },
            select: { id: true },
          });
        }
      }, LOCKED_WRITE),
    );
    return this.get(id);
  }

  private async loadTags(productId: number): Promise<ProductTagGroup[]> {
    const rows = await this.prisma.productTag.findMany({
      where: { productId },
      select: {
        tag: {
          select: {
            id: true,
            name: true,
            isActive: true,
            position: true,
            dimension: {
              select: { id: true, name: true, isActive: true, position: true },
            },
          },
        },
      },
    });
    const tags = rows
      .map((row) => row.tag)
      .sort(
        (a, b) =>
          a.dimension.position - b.dimension.position ||
          a.dimension.id - b.dimension.id ||
          a.position - b.position ||
          a.id - b.id,
      );
    const groups: ProductTagGroup[] = [];
    for (const { id, name, isActive, dimension } of tags) {
      let group = groups.at(-1);
      if (group?.dimension.id !== dimension.id) {
        group = {
          dimension: {
            id: dimension.id,
            name: dimension.name,
            isActive: dimension.isActive,
          },
          tags: [],
        };
        groups.push(group);
      }
      group.tags.push({ id, name, isActive });
    }
    return groups;
  }

  private async findProduct(id: number): Promise<ProductDetailRow> {
    const product = isValidId(id)
      ? await this.prisma.product.findUnique({
          where: { id },
          select: PRODUCT_DETAIL_SELECT,
        })
      : null;
    if (!product) {
      throw productNotFound();
    }
    return product;
  }

  private async loadRevision(
    productId: number,
    number: number,
    product: ProductRow,
  ): Promise<RevisionView> {
    if (!isValidRevisionNumber(number)) {
      throw revisionNotFound();
    }
    const [revision, template] = await Promise.all([
      this.prisma.sheetRevision.findUnique({
        where: { productId_number: { productId, number } },
        select: {
          ...REVISION_SELECT,
          values: { select: VALUE_SELECT },
        },
      }),
      this.prisma.sectorAttribute.findMany({
        where: { sectorId: product.category.sector.id },
        select: { attributeId: true, position: true },
      }),
    ]);
    if (!revision) {
      throw revisionNotFound();
    }
    const positions = new Map(
      template.map((row) => [row.attributeId, row.position]),
    );
    const values = revision.values
      .map((value) => toValueView(value, positions.get(value.attribute.id)))
      // Template order; values outside the template go last, by name.
      .sort(
        (a, b) =>
          (a.position ?? Infinity) - (b.position ?? Infinity) ||
          a.attribute.name.localeCompare(b.attribute.name),
      );
    return {
      ...toRevisionSummary(revision, product.revisions[0]?.number === number),
      values,
    };
  }
}

/**
 * Locks the product row, so revision changes of a product run one after the
 * other, and returns the sector of its template.
 */
async function lockProduct(
  tx: Transaction,
  id: number,
): Promise<{ sectorId: number }> {
  const rows = await tx.$queryRaw<{ sectorId: number }[]>`
    SELECT \`Category\`.\`sectorId\` AS \`sectorId\`
    FROM \`Product\`
    JOIN \`Category\` ON \`Category\`.\`id\` = \`Product\`.\`categoryId\`
    WHERE \`Product\`.\`id\` = ${id}
    FOR UPDATE`;
  const row = rows[0];
  if (!row) {
    throw productNotFound();
  }
  return { sectorId: Number(row.sectorId) };
}

/**
 * Reads the tags with their dimension under a shared lock, so neither can be
 * deactivated until the assignment is written: an inactive tag never gets in.
 *
 * Dimensions are locked before tags, each in id order: the same order as a
 * tag move (TagsService.updateTagWithDimension), so the two cannot deadlock.
 * A tag that moved between the plain read and its lock answers 409.
 */
async function lockTags(
  tx: Transaction,
  ids: number[],
): Promise<{ id: number; isActive: boolean; dimensionActive: boolean }[]> {
  const placed = await tx.$queryRaw<{ dimensionId: number }[]>`
    SELECT DISTINCT \`dimensionId\` FROM \`Tag\`
    WHERE \`id\` IN (${Prisma.join(ids)})`;
  if (placed.length === 0) {
    return [];
  }
  const dimensionIds = placed
    .map((row) => Number(row.dimensionId))
    .sort((a, b) => a - b);
  const dimensions = await tx.$queryRaw<{ id: number; isActive: unknown }[]>`
    SELECT \`id\`, \`isActive\` FROM \`TagDimension\`
    WHERE \`id\` IN (${Prisma.join(dimensionIds)})
    ORDER BY \`id\`
    FOR SHARE`;
  const tags = await tx.$queryRaw<
    { id: number; isActive: unknown; dimensionId: number }[]
  >`
    SELECT \`id\`, \`isActive\`, \`dimensionId\` FROM \`Tag\`
    WHERE \`id\` IN (${Prisma.join(ids)})
    ORDER BY \`id\`
    FOR SHARE`;
  // MySQL returns booleans as 0 or 1.
  const dimensionActive = new Map(
    dimensions.map((row) => [Number(row.id), Number(row.isActive) === 1]),
  );
  return tags.map((row) => {
    const active = dimensionActive.get(Number(row.dimensionId));
    if (active === undefined) {
      throw new ConflictException({
        message:
          'Otra persona modificó las etiquetas al mismo tiempo. Intente de nuevo.',
        field: 'tagIds',
      });
    }
    return {
      id: Number(row.id),
      isActive: Number(row.isActive) === 1,
      dimensionActive: active,
    };
  });
}

function currentRevision(tx: Transaction, productId: number) {
  return tx.sheetRevision.findFirst({
    where: { productId },
    orderBy: { number: 'desc' },
    select: { id: true, number: true, detail: true },
  });
}

/**
 * Undefined leaves the detail unchanged; an empty or blank text is stored as
 * null.
 */
function toDetail(
  detail: string | null | undefined,
): string | null | undefined {
  return detail === undefined ? undefined : detail?.trim() || null;
}

/**
 * Later revisions record why they were created, so their detail can be
 * changed but not erased; only the first revision may lose it. Revisions
 * created before the field existed have no detail and may stay without one,
 * which is why the caller checks only when a stored detail would be cleared.
 */
async function assertDetailCanBeCleared(
  tx: Transaction,
  productId: number,
  number: number,
): Promise<void> {
  const earlier = await tx.sheetRevision.findFirst({
    where: { productId, number: { lt: number } },
    select: { id: true },
  });
  if (earlier) {
    throw new BadRequestException({
      message:
        'El detalle de esta revisión no se puede borrar. Indique el motivo de la revisión.',
      field: 'detail',
    });
  }
}

function isValidRevisionNumber(number: number): boolean {
  return (
    Number.isInteger(number) && number >= 0 && number <= MAX_REVISION_NUMBER
  );
}

async function assertRevisionExists(
  tx: Transaction,
  productId: number,
  number: number,
): Promise<void> {
  if (!isValidRevisionNumber(number)) {
    throw revisionNotFound();
  }
  const revision = await tx.sheetRevision.findUnique({
    where: { productId_number: { productId, number } },
    select: { id: true },
  });
  if (!revision) {
    throw revisionNotFound();
  }
}

/**
 * Sector of the category. The shared lock keeps the category from moving to
 * another sector until the product is written (see CategoriesService).
 */
async function categorySector(
  tx: Transaction,
  categoryId: number,
): Promise<number> {
  const rows = await tx.$queryRaw<{ sectorId: number }[]>`
    SELECT \`sectorId\` FROM \`Category\` WHERE \`id\` = ${categoryId} FOR SHARE`;
  const category = rows[0];
  if (!category) {
    throw new BadRequestException({
      message: 'La categoría seleccionada no existe.',
      field: 'categoryId',
    });
  }
  return Number(category.sectorId);
}

/**
 * Checks the values against the sector template and turns them into rows.
 * Empty values are left out; required attributes must have one.
 */
async function buildValues(
  tx: Transaction,
  sectorId: number,
  input: SheetValueDto[],
): Promise<ValueData[]> {
  const template: TemplateEntry[] = await tx.sectorAttribute.findMany({
    where: { sectorId },
    orderBy: { position: 'asc' },
    select: {
      required: true,
      attribute: {
        select: {
          id: true,
          name: true,
          valueType: true,
          options: { where: { isActive: true }, select: { id: true } },
        },
      },
    },
  });
  const byAttribute = new Map(
    template.map((entry) => [entry.attribute.id, entry]),
  );
  const seen = new Set<number>();
  const rows: ValueData[] = [];
  for (const value of input) {
    if (seen.has(value.attributeId)) {
      throw invalidValue(value.attributeId, 'El atributo está repetido.');
    }
    seen.add(value.attributeId);
    const entry = byAttribute.get(value.attributeId);
    if (!entry) {
      throw invalidValue(
        value.attributeId,
        'El atributo no forma parte de la plantilla del sector.',
      );
    }
    const row = toValueData(entry, value);
    if (row) {
      rows.push(row);
    }
  }
  const missing = template.filter(
    (entry) =>
      entry.required &&
      !rows.some((row) => row.attributeId === entry.attribute.id),
  );
  if (missing.length > 0) {
    throw new BadRequestException({
      message: `Complete los campos obligatorios: ${missing.map((entry) => entry.attribute.name).join(', ')}.`,
      field: valueField(missing[0]!.attribute.id),
    });
  }
  return rows;
}

/** The row for a value, or null when it is empty. */
function toValueData(
  { attribute }: TemplateEntry,
  value: SheetValueDto,
): ValueData | null {
  const { id: attributeId, name, valueType } = attribute;
  const fail = (message: string) =>
    invalidValue(attributeId, `${name}: ${message}`);
  const text = value.text || null;
  const condition = value.condition || null;
  const points = value.points ?? [];
  const optionId = value.optionId ?? null;

  if (valueType !== AttributeValueType.OPTION && optionId !== null) {
    throw fail('no admite opciones.');
  }
  if (valueType !== AttributeValueType.SERIES && points.length > 0) {
    throw fail('no admite una serie de valores.');
  }
  if (valueType === AttributeValueType.SERIES && text !== null) {
    throw fail('se carga como una serie de valores.');
  }
  if (
    (valueType === AttributeValueType.TEXT ||
      valueType === AttributeValueType.OPTION) &&
    condition !== null
  ) {
    throw fail('no admite condición de ensayo.');
  }
  if (valueType === AttributeValueType.OPTION && text !== null) {
    throw fail('se elige de la lista de opciones.');
  }

  switch (valueType) {
    case AttributeValueType.TEXT:
      return text === null ? null : { attributeId, text };
    case AttributeValueType.OPTION:
      if (optionId === null) {
        return null;
      }
      if (!attribute.options.some((option) => option.id === optionId)) {
        throw fail('la opción no existe o está inactiva.');
      }
      return { attributeId, optionId };
    case AttributeValueType.NUMBER: {
      if (text === null) {
        if (condition !== null) {
          throw fail('ingrese el valor de la condición de ensayo.');
        }
        return null;
      }
      const { qualifier, min, max } = parse(text, fail);
      return {
        attributeId,
        text,
        qualifier,
        minValue: min,
        maxValue: max,
        condition,
      };
    }
    case AttributeValueType.SERIES: {
      if (points.length === 0) {
        if (condition !== null) {
          throw fail('ingrese los valores de la condición de ensayo.');
        }
        return null;
      }
      const temperatures = points.map((point) => point.temperature ?? null);
      if (new Set(temperatures).size !== temperatures.length) {
        throw fail('hay temperaturas de ensayo repetidas.');
      }
      return {
        attributeId,
        condition,
        points: {
          create: points.map((point, index) => {
            const { qualifier, min, max } = parse(point.text, fail);
            return {
              position: index + 1,
              temperature: point.temperature ?? null,
              text: point.text,
              qualifier,
              minValue: min,
              maxValue: max,
            };
          }),
        },
      };
    }
  }
}

function parse(
  text: string,
  fail: (message: string) => BadRequestException,
): ReturnType<typeof parseNumericValue> {
  try {
    return parseNumericValue(text);
  } catch (error) {
    if (error instanceof NumericValueError) {
      throw fail(`"${text}" no es un valor válido. ${error.message}`);
    }
    throw error;
  }
}

/** YYYY-MM-DD, already checked by the DTO, as a real calendar date. */
/** Sheet dates are recent; this catches typos such as 0201 or 20214. */
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

function parseDate(text: string): Date {
  const date = new Date(`${text}T00:00:00.000Z`);
  const year = date.getUTCFullYear();
  if (
    Number.isNaN(date.getTime()) ||
    formatDate(date) !== text ||
    year < MIN_YEAR ||
    year > MAX_YEAR
  ) {
    throw new BadRequestException({
      message: 'La fecha no es válida.',
      field: 'date',
    });
  }
  return date;
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toSummary<Row extends ProductRow>({
  revisions,
  ...product
}: Row): WithCurrentRevision<Row> {
  const current = revisions[0];
  return {
    ...product,
    currentRevision: current
      ? { number: current.number, date: formatDate(current.date) }
      : null,
  };
}

function toRevisionSummary(
  revision: RevisionRow,
  isCurrent: boolean,
): RevisionSummary {
  return { ...revision, date: formatDate(revision.date), isCurrent };
}

function decimal(value: Prisma.Decimal | null): string | null {
  return value === null ? null : value.toString();
}

function toValueView(
  value: ValueRow,
  position: number | undefined,
): SheetValueView {
  return {
    ...value,
    position: position ?? null,
    minValue: decimal(value.minValue),
    maxValue: decimal(value.maxValue),
    points: value.points.map((point) => ({
      ...point,
      minValue: decimal(point.minValue),
      maxValue: decimal(point.maxValue),
    })),
  };
}

const DUPLICATES: [index: string, field: string, message: string][] = [
  ['Product_name_key', 'name', 'Ya existe un producto con ese nombre.'],
  ['Product_code_key', 'code', 'Ya existe un producto con ese código.'],
  [
    'SheetRevision_productId_number_key',
    'number',
    'Ya existe una revisión con ese número.',
  ],
];

async function mapErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      const index = duplicateIndex(error);
      const match = DUPLICATES.find(
        ([name, column]) =>
          index.includes(name) || index.split(',').includes(column),
      );
      if (match) {
        throw new ConflictException({ message: match[2], field: match[1] });
      }
    }
    // A category, attribute or option deleted meanwhile.
    if (isMissingReference(error)) {
      throw new ConflictException(
        'Los datos de la ficha cambiaron mientras se guardaba. Actualice la página e inténtelo nuevamente.',
      );
    }
    throw error;
  }
}

function valueField(attributeId: number): string {
  return `values.${attributeId}`;
}

function invalidValue(
  attributeId: number,
  message: string,
): BadRequestException {
  return new BadRequestException({ message, field: valueField(attributeId) });
}

function invalidTags(message: string): BadRequestException {
  return new BadRequestException({ message, field: 'tagIds' });
}

function productNotFound(): NotFoundException {
  return new NotFoundException('El producto no existe.');
}

function revisionNotFound(): NotFoundException {
  return new NotFoundException('La revisión no existe.');
}
