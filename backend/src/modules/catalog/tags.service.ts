import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
  isMissingRow,
} from './catalog-errors';
import type {
  CreateTagDimensionDto,
  CreateTagDto,
  CreateTagWithDimensionDto,
  ListTagDimensionsDto,
  ListTagsDto,
  ReorderTagDimensionsDto,
  ReorderTagsDto,
  SortDirection,
  TagSort,
  UpdateTagDimensionDto,
  UpdateTagWithDimensionDto,
} from './dto/tag.dto';

const TAG_VIEW = {
  id: true,
  name: true,
  position: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  ...AUDIT_REFERENCES,
} as const satisfies Prisma.TagSelect;

const ORDER = [
  { position: 'asc' },
  { id: 'asc' },
] as const satisfies Prisma.TagOrderByWithRelationInput[];

/**
 * Order of the flat tag list. Every order ends with the tag id, so pages
 * never overlap or skip rows.
 */
export function tagRowOrder(
  sortBy: TagSort,
  sortDir: SortDirection,
): Prisma.TagOrderByWithRelationInput[] {
  if (sortBy === 'dimension') {
    // Only the dimensions are reversed: their tags stay in selector order.
    return [
      { dimension: { name: sortDir } },
      { dimensionId: sortDir },
      ...ORDER,
    ];
  }
  return [
    { dimension: { position: sortDir } },
    { dimensionId: sortDir },
    { position: sortDir },
    { id: sortDir },
  ];
}

function dimensionView(includeInactive: boolean) {
  return {
    id: true,
    name: true,
    position: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
    ...AUDIT_REFERENCES,
    tags: {
      select: TAG_VIEW,
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [...ORDER],
    },
  } as const satisfies Prisma.TagDimensionSelect;
}

export type TagDimensionView = Prisma.TagDimensionGetPayload<{
  select: ReturnType<typeof dimensionView>;
}>;

/**
 * A tag with its dimension, for the flat list. The creator carries names
 * because the list shows them in its "Creado por" column.
 */
const TAG_ROW_VIEW = {
  ...TAG_VIEW,
  creator: AUDIT_USER,
  dimension: {
    select: { id: true, name: true, position: true, isActive: true },
  },
} as const satisfies Prisma.TagSelect;

export type TagRowView = Prisma.TagGetPayload<{ select: typeof TAG_ROW_VIEW }>;

/** A single tag: the row plus the names of its creator and last editor. */
const TAG_DETAIL_VIEW = {
  ...TAG_ROW_VIEW,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.TagSelect;

export type TagDetailView = Prisma.TagGetPayload<{
  select: typeof TAG_DETAIL_VIEW;
}>;

type Transaction = Prisma.TransactionClient;

/** See SectorTemplatesService: reads after the lock see committed changes. */
const LOCKED_WRITE = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
};

/**
 * Classification dimensions (Industria, Atmósfera…) and their tags. Both are
 * deactivated rather than deleted, and positions are kept contiguous from 1.
 */
@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every dimension with its tags, in display order. */
  list({
    includeInactive = false,
  }: ListTagDimensionsDto): Promise<TagDimensionView[]> {
    return this.prisma.tagDimension.findMany({
      where: includeInactive ? undefined : { isActive: true },
      select: dimensionView(includeInactive),
      orderBy: [...ORDER],
    });
  }

  /** The dimension with all its tags, inactive ones included. */
  async getDimension(id: number): Promise<TagDimensionView> {
    const dimension = isValidId(id)
      ? await this.prisma.tagDimension.findUnique({
          where: { id },
          select: dimensionView(true),
        })
      : null;
    if (!dimension) {
      throw dimensionNotFound();
    }
    return dimension;
  }

  /** Appends the dimension at the end. */
  async createDimension(
    actor: AuthUser,
    dto: CreateTagDimensionDto,
  ): Promise<TagDimensionView> {
    const id = await mapErrors(DIMENSION_ERRORS, () =>
      this.prisma.$transaction(async (tx) => {
        const count = (await lockDimensions(tx)).length;
        const dimension = await tx.tagDimension.create({
          data: {
            name: dto.name,
            position: count + 1,
            isActive: dto.isActive ?? true,
            creatorUserId: actor.id,
          },
          select: { id: true },
        });
        return dimension.id;
      }, LOCKED_WRITE),
    );
    return this.getDimension(id);
  }

  async updateDimension(
    actor: AuthUser,
    id: number,
    dto: UpdateTagDimensionDto,
  ): Promise<TagDimensionView> {
    const current = await this.getDimension(id);
    if (dto.name === undefined && dto.isActive === undefined) {
      return current;
    }
    await mapErrors(DIMENSION_ERRORS, () =>
      this.prisma.tagDimension.update({
        where: { id },
        data: {
          name: dto.name,
          isActive: dto.isActive,
          updaterUserId: actor.id,
        },
        select: { id: true },
      }),
    );
    return this.getDimension(id);
  }

  /** Takes every dimension in its new order. */
  async reorderDimensions(
    dto: ReorderTagDimensionsDto,
  ): Promise<TagDimensionView[]> {
    await this.prisma.$transaction(async (tx) => {
      const rows = await lockDimensions(tx);
      await applyOrder(
        (id, position) =>
          tx.tagDimension.update({
            where: { id },
            data: { position },
            select: { id: true },
          }),
        rows,
        dto.dimensionIds,
        {
          message:
            'Las dimensiones fueron modificadas por otra persona. Actualice la página e inténtelo nuevamente.',
          field: 'dimensionIds',
        },
      );
    }, LOCKED_WRITE);
    return this.list({ includeInactive: true });
  }

  /** Appends the tag at the end of its dimension. */
  async createTag(
    actor: AuthUser,
    dimensionId: number,
    dto: CreateTagDto,
  ): Promise<TagDimensionView> {
    await mapErrors(TAG_ERRORS, () =>
      this.prisma.$transaction(async (tx) => {
        await lockDimension(tx, dimensionId);
        const count = await tx.tag.count({ where: { dimensionId } });
        await tx.tag.create({
          data: {
            dimensionId,
            name: dto.name,
            position: count + 1,
            isActive: dto.isActive ?? true,
            creatorUserId: actor.id,
          },
          select: { id: true },
        });
      }, LOCKED_WRITE),
    );
    return this.getDimension(dimensionId);
  }

  /**
   * Every tag with its dimension, in the order the selector shows them:
   * dimension position, then tag position. The search matches the tag or its
   * dimension, every word.
   */
  async listTags({
    page,
    pageSize,
    search,
    dimensionId,
    isActive,
    sortBy = 'order',
    sortDir = 'asc',
  }: ListTagsDto): Promise<Page<TagRowView>> {
    const where: Prisma.TagWhereInput = {
      dimensionId,
      isActive,
      AND: searchTerms(search).map((term) => {
        const contains = escapeLike(term);
        return {
          OR: [{ name: { contains } }, { dimension: { name: { contains } } }],
        };
      }),
    };
    const [items, total] = await Promise.all([
      this.prisma.tag.findMany({
        where,
        select: TAG_ROW_VIEW,
        orderBy: tagRowOrder(sortBy, sortDir),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.tag.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async getTag(id: number): Promise<TagDetailView> {
    const tag = isValidId(id)
      ? await this.prisma.tag.findUnique({
          where: { id },
          select: TAG_DETAIL_VIEW,
        })
      : null;
    if (!tag) {
      throw tagNotFound();
    }
    return tag;
  }

  /**
   * Appends the tag at the end of its dimension. With dimensionName the
   * dimension is created first, in the same transaction, so a failed tag
   * leaves no empty dimension behind.
   */
  async createTagWithDimension(
    actor: AuthUser,
    dto: CreateTagWithDimensionDto,
  ): Promise<TagDetailView> {
    const target = dimensionTarget(dto, true);
    const id = await mapTagWriteErrors(() =>
      this.prisma.$transaction(async (tx) => {
        const dimensionId = await lockTarget(tx, actor, target);
        const count = await tx.tag.count({ where: { dimensionId } });
        const tag = await tx.tag.create({
          data: {
            dimensionId,
            name: dto.name,
            position: count + 1,
            isActive: dto.isActive ?? true,
            creatorUserId: actor.id,
          },
          select: { id: true },
        });
        return tag.id;
      }, LOCKED_WRITE),
    );
    return this.getTag(id);
  }

  /**
   * Renames, (de)activates and moves the tag. A move appends it to the end of
   * the target dimension (created when it is new) and closes the gap in the
   * old one; its product assignments stay.
   */
  async updateTagWithDimension(
    actor: AuthUser,
    id: number,
    dto: UpdateTagWithDimensionDto,
  ): Promise<TagDetailView> {
    const target = dimensionTarget(dto, false);
    const current = await this.getTag(id);
    const moveTo =
      target !== undefined &&
      !('id' in target && target.id === current.dimension.id)
        ? target
        : undefined;
    const moves = moveTo !== undefined;
    if (!moves && dto.name === undefined && dto.isActive === undefined) {
      return current;
    }
    await mapTagWriteErrors(() =>
      this.prisma.$transaction(async (tx) => {
        let dimensionId = current.dimension.id;
        if (moveTo) {
          // Dimension rows first (in id order), then the tag row: the same
          // order as ProductsService.lockTags, so the two cannot deadlock.
          if ('id' in moveTo) {
            const active = await lockDimensionsById(tx, [
              current.dimension.id,
              moveTo.id,
            ]);
            assertActiveTarget(active, moveTo.id);
            dimensionId = moveTo.id;
          } else {
            dimensionId = await lockTarget(tx, actor, moveTo);
          }
        }
        const tag = await lockTag(tx, id);
        if (tag.dimensionId !== current.dimension.id) {
          throw new ConflictException({
            message:
              'La etiqueta fue modificada por otra persona. Actualice la página e inténtelo nuevamente.',
          });
        }
        const data: Prisma.TagUncheckedUpdateInput = {
          name: dto.name,
          isActive: dto.isActive,
          updaterUserId: actor.id,
        };
        if (moves) {
          const count = await tx.tag.count({ where: { dimensionId } });
          data.dimensionId = dimensionId;
          data.position = count + 1;
        }
        await tx.tag.update({ where: { id }, data, select: { id: true } });
        if (moves) {
          // The tags after it move up. Raw SQL, because Prisma would also
          // stamp their updatedAt: only the edited tag counts as modified.
          await tx.$executeRaw`
            UPDATE \`Tag\` SET \`position\` = \`position\` - 1
            WHERE \`dimensionId\` = ${tag.dimensionId}
              AND \`position\` > ${tag.position}`;
        }
      }, LOCKED_WRITE),
    );
    return this.getTag(id);
  }

  /** Takes every tag of the dimension in its new order. */
  async reorderTags(
    dimensionId: number,
    dto: ReorderTagsDto,
  ): Promise<TagDimensionView> {
    await this.prisma.$transaction(async (tx) => {
      await lockDimension(tx, dimensionId);
      const rows = await tx.tag.findMany({
        where: { dimensionId },
        select: { id: true, position: true },
      });
      // Raw SQL so the order change does not stamp updatedAt: reordering is
      // not an edit of the tags themselves.
      await applyOrder(
        (id, position) =>
          tx.$executeRaw`
            UPDATE \`Tag\` SET \`position\` = ${position} WHERE \`id\` = ${id}`,
        rows,
        dto.tagIds,
        {
          message:
            'Las etiquetas fueron modificadas por otra persona. Actualice la página e inténtelo nuevamente.',
          field: 'tagIds',
        },
      );
    }, LOCKED_WRITE);
    return this.getDimension(dimensionId);
  }
}

/**
 * Locks every dimension row, so changes to the order of the dimensions run
 * one after the other, and returns them.
 */
function lockDimensions(
  tx: Transaction,
): Promise<{ id: number; position: number }[]> {
  return tx.$queryRaw<{ id: number; position: number }[]>`
    SELECT \`id\`, \`position\` FROM \`TagDimension\` FOR UPDATE`;
}

/** Locks the dimension, so changes to its tags run one after the other. */
async function lockDimension(tx: Transaction, id: number): Promise<void> {
  if (!isValidId(id)) {
    throw dimensionNotFound();
  }
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT \`id\` FROM \`TagDimension\` WHERE \`id\` = ${id} FOR UPDATE`;
  if (rows.length === 0) {
    throw dimensionNotFound();
  }
}

/** Where a tag goes: an existing dimension, or a new one by name. */
type DimensionTarget = { id: number } | { name: string };

/**
 * Reads dimensionId / dimensionName. At most one may be given; on create one
 * is required.
 */
function dimensionTarget(
  dto: { dimensionId?: number; dimensionName?: string },
  required: true,
): DimensionTarget;
function dimensionTarget(
  dto: { dimensionId?: number; dimensionName?: string },
  required: false,
): DimensionTarget | undefined;
function dimensionTarget(
  dto: { dimensionId?: number; dimensionName?: string },
  required: boolean,
): DimensionTarget | undefined {
  const hasId = dto.dimensionId !== undefined;
  const hasName = dto.dimensionName !== undefined;
  if (hasId && hasName) {
    throw new BadRequestException({
      message: 'Elija una dimensión existente o escriba una nueva, no ambas.',
      field: 'dimensionId',
    });
  }
  if (hasId) {
    return { id: dto.dimensionId! };
  }
  if (hasName) {
    return { name: dto.dimensionName! };
  }
  if (required) {
    throw new BadRequestException({
      message: 'Elija una dimensión o escriba una nueva.',
      field: 'dimensionId',
    });
  }
  return undefined;
}

/**
 * Locks the target dimension, creating it at the end when it is new, and
 * returns its id. A new dimension locks every dimension, like createDimension.
 */
async function lockTarget(
  tx: Transaction,
  actor: AuthUser,
  target: DimensionTarget,
): Promise<number> {
  if ('id' in target) {
    assertActiveTarget(await lockDimensionsById(tx, [target.id]), target.id);
    return target.id;
  }
  // With no dimension rows there is nothing to lock, so two first dimensions
  // created at once could both get position 1. Accepted: the seed always
  // creates dimensions, and a reorder fixes it.
  const count = (await lockDimensions(tx)).length;
  const dimension = await tx.tagDimension.create({
    data: {
      name: target.name,
      position: count + 1,
      isActive: true,
      creatorUserId: actor.id,
    },
    select: { id: true },
  });
  return dimension.id;
}

/**
 * Locks the given dimensions in id order and returns whether each is active.
 * A missing one is a bad request: it was chosen in the form.
 */
async function lockDimensionsById(
  tx: Transaction,
  ids: number[],
): Promise<Map<number, boolean>> {
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  const rows = await tx.$queryRaw<{ id: number; isActive: unknown }[]>`
    SELECT \`id\`, \`isActive\` FROM \`TagDimension\`
    WHERE \`id\` IN (${Prisma.join(unique)})
    ORDER BY \`id\` FOR UPDATE`;
  if (rows.length !== unique.length) {
    throw missingDimension();
  }
  // MySQL returns booleans as 0 or 1.
  return new Map(
    rows.map((row) => [Number(row.id), Number(row.isActive) === 1]),
  );
}

/** Tags cannot be added to, or moved into, an inactive dimension. */
function assertActiveTarget(active: Map<number, boolean>, id: number): void {
  if (active.get(id) !== true) {
    throw new BadRequestException({
      message:
        'La dimensión seleccionada está inactiva. Elija una dimensión activa.',
      field: 'dimensionId',
    });
  }
}

/** Locks the tag row and returns where it is now. */
async function lockTag(
  tx: Transaction,
  id: number,
): Promise<{ dimensionId: number; position: number }> {
  const rows = await tx.$queryRaw<{ dimensionId: number; position: number }[]>`
    SELECT \`dimensionId\`, \`position\` FROM \`Tag\` WHERE \`id\` = ${id} FOR UPDATE`;
  const row = rows[0];
  if (!row) {
    throw tagNotFound();
  }
  return {
    dimensionId: Number(row.dimensionId),
    position: Number(row.position),
  };
}

/**
 * Maps write errors of the flat tag endpoints to the form field at fault: a
 * duplicate dimension name, a duplicate tag name within the dimension, or a
 * dimension deleted meanwhile.
 */
async function mapTagWriteErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      if (duplicateIndex(error).includes('TagDimension')) {
        throw new ConflictException({
          message: DIMENSION_ERRORS.duplicate,
          field: 'dimensionName',
        });
      }
      throw new ConflictException({
        message: TAG_ERRORS.duplicate,
        field: 'name',
      });
    }
    if (isMissingReference(error)) {
      throw missingDimension();
    }
    if (isMissingRow(error)) {
      throw tagNotFound();
    }
    throw error;
  }
}

function missingDimension(): BadRequestException {
  return new BadRequestException({
    message: 'La dimensión seleccionada no existe.',
    field: 'dimensionId',
  });
}

/**
 * Writes the new order. The list must hold exactly the current rows: any
 * difference means someone else changed them since the page was loaded.
 */
async function applyOrder(
  setPosition: (id: number, position: number) => Promise<unknown>,
  rows: { id: number; position: number }[],
  ids: number[],
  conflict: { message: string; field: string },
): Promise<void> {
  const byId = new Map(
    rows.map((row) => [Number(row.id), Number(row.position)]),
  );
  if (
    ids.length !== rows.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !byId.has(id))
  ) {
    throw new ConflictException(conflict);
  }
  for (const [index, id] of ids.entries()) {
    if (byId.get(id) !== index + 1) {
      await setPosition(id, index + 1);
    }
  }
}

interface ErrorMessages {
  duplicate: string;
  notFound: () => NotFoundException;
}

const DIMENSION_ERRORS: ErrorMessages = {
  duplicate: 'Ya existe una dimensión con ese nombre.',
  notFound: () => dimensionNotFound(),
};
const TAG_ERRORS: ErrorMessages = {
  duplicate: 'Ya existe una etiqueta con ese nombre en la dimensión.',
  notFound: () => tagNotFound(),
};

/** Names are unique ignoring case and accents (utf8mb4_unicode_ci). */
async function mapErrors<T>(
  errors: ErrorMessages,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      throw new ConflictException({ message: errors.duplicate, field: 'name' });
    }
    if (isMissingRow(error)) {
      throw errors.notFound();
    }
    throw error;
  }
}

function dimensionNotFound(): NotFoundException {
  return new NotFoundException('La dimensión no existe.');
}

function tagNotFound(): NotFoundException {
  return new NotFoundException('La etiqueta no existe.');
}
