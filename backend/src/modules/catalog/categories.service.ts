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
  isDuplicate,
  isMissingReference,
  isMissingRow,
} from './catalog-errors';
import type {
  CreateCategoryDto,
  ListCategoriesDto,
  UpdateCategoryDto,
} from './dto/category.dto';

const CATEGORY_VIEW = {
  id: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  sector: { select: { id: true, name: true } },
  ...AUDIT_REFERENCES,
} as const satisfies Prisma.CategorySelect;

export type CategoryView = Prisma.CategoryGetPayload<{
  select: typeof CATEGORY_VIEW;
}>;

/**
 * A single category: the row plus the names of its creator and last editor.
 * The list keeps the lighter references.
 */
const CATEGORY_DETAIL_VIEW = {
  ...CATEGORY_VIEW,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.CategorySelect;

export type CategoryDetailView = Prisma.CategoryGetPayload<{
  select: typeof CATEGORY_DETAIL_VIEW;
}>;

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    page,
    pageSize,
    search,
    sectorId,
    isActive,
  }: ListCategoriesDto): Promise<Page<CategoryView>> {
    const where: Prisma.CategoryWhereInput = {
      sectorId,
      isActive,
      // Every word must match the category or its sector.
      AND: searchTerms(search).map((term) => {
        const contains = escapeLike(term);
        return {
          OR: [{ name: { contains } }, { sector: { name: { contains } } }],
        };
      }),
    };
    const [items, total] = await Promise.all([
      this.prisma.category.findMany({
        where,
        select: CATEGORY_VIEW,
        orderBy: [{ sector: { name: 'asc' } }, { name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.category.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(id: number): Promise<CategoryDetailView> {
    const category = isValidId(id)
      ? await this.prisma.category.findUnique({
          where: { id },
          select: CATEGORY_DETAIL_VIEW,
        })
      : null;
    if (!category) {
      throw notFound();
    }
    return category;
  }

  async create(actor: AuthUser, dto: CreateCategoryDto): Promise<CategoryView> {
    await this.assertSectorExists(dto.sectorId);
    return mapErrors(() =>
      this.prisma.category.create({
        data: {
          sectorId: dto.sectorId,
          name: dto.name,
          isActive: dto.isActive ?? true,
          creatorUserId: actor.id,
        },
        select: CATEGORY_VIEW,
      }),
    );
  }

  async update(
    actor: AuthUser,
    id: number,
    dto: UpdateCategoryDto,
  ): Promise<CategoryDetailView> {
    const current = await this.get(id);
    if (Object.values(dto).every((value) => value === undefined)) {
      return current;
    }
    if (dto.sectorId !== undefined) {
      await this.assertSectorExists(dto.sectorId);
    }
    return mapErrors(() =>
      this.prisma.$transaction(
        async (tx) => {
          if (dto.sectorId !== undefined) {
            await assertSectorChangeAllowed(tx, id, dto.sectorId);
          }
          return tx.category.update({
            where: { id },
            data: {
              sectorId: dto.sectorId,
              name: dto.name,
              isActive: dto.isActive,
              updaterUserId: actor.id,
            },
            select: CATEGORY_DETAIL_VIEW,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      ),
    );
  }

  private async assertSectorExists(sectorId: number): Promise<void> {
    const sector = await this.prisma.sector.findUnique({
      where: { id: sectorId },
      select: { id: true },
    });
    if (!sector) {
      throw missingSector();
    }
  }
}

/**
 * The technical sheets of a category follow the template of its sector, so a
 * category with products cannot move to another sector. Locks the category
 * row, so a product created meanwhile waits for the move (or sees it).
 */
async function assertSectorChangeAllowed(
  tx: Prisma.TransactionClient,
  id: number,
  sectorId: number,
): Promise<void> {
  const rows = await tx.$queryRaw<{ sectorId: number }[]>`
    SELECT \`sectorId\` FROM \`Category\` WHERE \`id\` = ${id} FOR UPDATE`;
  const current = rows[0];
  if (!current || Number(current.sectorId) === sectorId) {
    return;
  }
  const products = await tx.product.count({ where: { categoryId: id } });
  if (products > 0) {
    throw new ConflictException({
      message:
        'No se puede mover la categoría a otro sector porque tiene productos. Sus fichas técnicas siguen la plantilla del sector actual.',
      field: 'sectorId',
    });
  }
}

async function mapErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      throw new ConflictException({
        message: 'Ya existe una categoría con ese nombre en el sector.',
        field: 'name',
      });
    }
    // Sectors cannot be deleted today; this covers a future deletion.
    if (isMissingReference(error)) {
      throw missingSector();
    }
    if (isMissingRow(error)) {
      throw notFound();
    }
    throw error;
  }
}

function missingSector(): BadRequestException {
  return new BadRequestException({
    message: 'El sector seleccionado no existe.',
    field: 'sectorId',
  });
}

function notFound(): NotFoundException {
  return new NotFoundException('La categoría no existe.');
}
