import type { PrismaService } from '../../prisma/prisma.service';
import { DashboardService, monthBounds } from './dashboard.service';

describe('monthBounds', () => {
  it('spans the calendar month in local time, also across years', () => {
    expect(monthBounds(new Date(2027, 0, 15, 10))).toEqual({
      lastMonth: new Date(2026, 11, 1),
      thisMonth: new Date(2027, 0, 1),
      nextMonth: new Date(2027, 1, 1),
    });
  });
});

describe('DashboardService.summary', () => {
  function setup() {
    const prisma = {
      product: {
        groupBy: jest.fn().mockResolvedValue([
          { isActive: true, _count: { _all: 12 } },
          { isActive: false, _count: { _all: 3 } },
        ]),
      },
      sheetRevision: {
        count: jest.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(2),
        findMany: jest.fn().mockResolvedValue([
          {
            number: 5,
            date: new Date('2026-12-01T00:00:00Z'),
            createdAt: new Date('2026-12-02T11:30:00Z'),
            product: { id: 9, name: 'Ladrillo 70', code: 'A023' },
            creator: {
              id: 2,
              firstName: 'Ana',
              lastName: 'Gómez',
              username: 'agomez',
            },
          },
        ]),
      },
      sector: {
        findMany: jest.fn().mockResolvedValue([
          { id: 1, name: 'Aglomerados', categories: [] },
          {
            id: 2,
            name: 'Monolíticos',
            categories: [
              { _count: { products: 4 } },
              { _count: { products: 3 } },
            ],
          },
        ]),
      },
    };
    const service = new DashboardService(prisma as unknown as PrismaService);
    return { service, prisma };
  }

  it('assembles every figure from grouped queries', async () => {
    const { service, prisma } = setup();
    const now = new Date(2026, 11, 9, 12);
    await expect(service.summary(now)).resolves.toEqual({
      products: { active: 12, inactive: 3 },
      revisionsThisMonth: 4,
      revisionsLastMonth: 2,
      bySector: [
        { sectorId: 2, name: 'Monolíticos', active: 7 },
        { sectorId: 1, name: 'Aglomerados', active: 0 },
      ],
      recentRevisions: [
        {
          productId: 9,
          productName: 'Ladrillo 70',
          code: 'A023',
          number: 5,
          date: '2026-12-01',
          createdAt: new Date('2026-12-02T11:30:00Z'),
          author: {
            id: 2,
            firstName: 'Ana',
            lastName: 'Gómez',
            username: 'agomez',
          },
        },
      ],
    });
    expect(prisma.sheetRevision.count).toHaveBeenNthCalledWith(1, {
      where: {
        createdAt: { gte: new Date(2026, 11, 1), lt: new Date(2027, 0, 1) },
      },
    });
    expect(prisma.sheetRevision.count).toHaveBeenNthCalledWith(2, {
      where: {
        createdAt: { gte: new Date(2026, 10, 1), lt: new Date(2026, 11, 1) },
      },
    });
    expect(prisma.sector.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: true } }),
    );
  });

  it('reports zero for a status without products', async () => {
    const { service, prisma } = setup();
    prisma.product.groupBy.mockResolvedValue([
      { isActive: true, _count: { _all: 5 } },
    ]);
    const result = await service.summary();
    expect(result.products).toEqual({ active: 5, inactive: 0 });
  });
});
