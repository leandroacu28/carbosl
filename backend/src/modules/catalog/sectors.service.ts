import {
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
  isMissingRow,
} from './catalog-errors';
import type {
  CreateSectorDto,
  ListSectorsDto,
  UpdateSectorDto,
} from './dto/sector.dto';

const SECTOR_VIEW = {
  id: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  ...AUDIT_REFERENCES,
} as const satisfies Prisma.SectorSelect;

export type SectorView = Prisma.SectorGetPayload<{
  select: typeof SECTOR_VIEW;
}>;

/**
 * A single sector: the row plus the names of its creator and last editor.
 * The list keeps the lighter references.
 */
const SECTOR_DETAIL_VIEW = {
  ...SECTOR_VIEW,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.SectorSelect;

export type SectorDetailView = Prisma.SectorGetPayload<{
  select: typeof SECTOR_DETAIL_VIEW;
}>;

@Injectable()
export class SectorsService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    page,
    pageSize,
    search,
    isActive,
  }: ListSectorsDto): Promise<Page<SectorView>> {
    const where: Prisma.SectorWhereInput = {
      isActive,
      AND: searchTerms(search).map((term) => ({
        name: { contains: escapeLike(term) },
      })),
    };
    const [items, total] = await Promise.all([
      this.prisma.sector.findMany({
        where,
        select: SECTOR_VIEW,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.sector.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(id: number): Promise<SectorDetailView> {
    const sector = isValidId(id)
      ? await this.prisma.sector.findUnique({
          where: { id },
          select: SECTOR_DETAIL_VIEW,
        })
      : null;
    if (!sector) {
      throw notFound();
    }
    return sector;
  }

  create(actor: AuthUser, dto: CreateSectorDto): Promise<SectorView> {
    return mapErrors(() =>
      this.prisma.sector.create({
        data: {
          name: dto.name,
          isActive: dto.isActive ?? true,
          creatorUserId: actor.id,
        },
        select: SECTOR_VIEW,
      }),
    );
  }

  async update(
    actor: AuthUser,
    id: number,
    dto: UpdateSectorDto,
  ): Promise<SectorDetailView> {
    const current = await this.get(id);
    if (dto.name === undefined && dto.isActive === undefined) {
      return current;
    }
    return mapErrors(() =>
      this.prisma.sector.update({
        where: { id },
        data: {
          name: dto.name,
          isActive: dto.isActive,
          updaterUserId: actor.id,
        },
        select: SECTOR_DETAIL_VIEW,
      }),
    );
  }
}

async function mapErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      throw new ConflictException({
        message: 'Ya existe un sector con ese nombre.',
        field: 'name',
      });
    }
    if (isMissingRow(error)) {
      throw notFound();
    }
    throw error;
  }
}

function notFound(): NotFoundException {
  return new NotFoundException('El sector no existe.');
}
