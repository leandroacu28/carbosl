import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AUDIT_USER } from '../catalog/catalog-errors';

const RECENT_REVISIONS = 5;

export interface SectorLoad {
  sectorId: number;
  name: string;
  /** Active products of the sector. */
  active: number;
}

export interface RecentRevision {
  productId: number;
  productName: string;
  code: string;
  number: number;
  /** Date printed on the sheet, YYYY-MM-DD. */
  date: string;
  /** When the revision was created in the system. */
  createdAt: Date;
  author: {
    id: number;
    firstName: string | null;
    lastName: string | null;
    username: string;
  } | null;
}

export interface DashboardSummary {
  products: { active: number; inactive: number };
  /** Revisions created this calendar month (server time zone). */
  revisionsThisMonth: number;
  revisionsLastMonth: number;
  /** Active sectors, most active products first. */
  bySector: SectorLoad[];
  /** Last revisions created, newest first. */
  recentRevisions: RecentRevision[];
}

/**
 * Start of the current, previous and next calendar month in the server's
 * local time zone (the process TZ), as absolute instants.
 */
export function monthBounds(now: Date): {
  lastMonth: Date;
  thisMonth: Date;
  nextMonth: Date;
} {
  const year = now.getFullYear();
  const month = now.getMonth();
  return {
    lastMonth: new Date(year, month - 1, 1),
    thisMonth: new Date(year, month, 1),
    nextMonth: new Date(year, month + 1, 1),
  };
}

/**
 * Read-only summary of the catalog for the home page. Every figure is a
 * grouped query; nothing iterates over products with one query each.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(now = new Date()): Promise<DashboardSummary> {
    const { lastMonth, thisMonth, nextMonth } = monthBounds(now);
    const [statuses, revisionsThisMonth, revisionsLastMonth, sectors, recent] =
      await Promise.all([
        this.prisma.product.groupBy({
          by: ['isActive'],
          _count: { _all: true },
        }),
        this.prisma.sheetRevision.count({
          where: { createdAt: { gte: thisMonth, lt: nextMonth } },
        }),
        this.prisma.sheetRevision.count({
          where: { createdAt: { gte: lastMonth, lt: thisMonth } },
        }),
        this.prisma.sector.findMany({
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            categories: {
              select: {
                _count: {
                  select: { products: { where: { isActive: true } } },
                },
              },
            },
          },
        }),
        this.prisma.sheetRevision.findMany({
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: RECENT_REVISIONS,
          select: {
            number: true,
            date: true,
            createdAt: true,
            product: { select: { id: true, name: true, code: true } },
            creator: AUDIT_USER,
          },
        }),
      ]);

    const countOf = (isActive: boolean) =>
      statuses.find((row) => row.isActive === isActive)?._count._all ?? 0;

    return {
      products: { active: countOf(true), inactive: countOf(false) },
      revisionsThisMonth,
      revisionsLastMonth,
      bySector: sectors
        .map((sector): SectorLoad => ({
          sectorId: sector.id,
          name: sector.name,
          active: sector.categories.reduce(
            (sum, category) => sum + category._count.products,
            0,
          ),
        }))
        .sort(
          (a, b) => b.active - a.active || a.name.localeCompare(b.name, 'es'),
        ),
      recentRevisions: recent.map((revision): RecentRevision => ({
        productId: revision.product.id,
        productName: revision.product.name,
        code: revision.product.code,
        number: revision.number,
        date: revision.date.toISOString().slice(0, 10),
        createdAt: revision.createdAt,
        author: revision.creator,
      })),
    };
  }
}
