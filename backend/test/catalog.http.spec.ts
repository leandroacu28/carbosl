import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { LEGACY_EMPLOYEE_PROFILE } from './permission-fixtures';

const PASSWORD = 'correct-password';

interface Named {
  id: number;
  name: string;
  isActive: boolean;
  sectorId?: number;
  creatorUserId: number | null;
  updaterUserId: number | null;
}

describe('Catalog HTTP API', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  let sectors: Named[];
  let categories: Named[];

  const users = () =>
    (
      [
        [1, 'lacuna', Role.MASTER],
        [2, 'admin', Role.ADMIN],
        [3, 'employee', Role.EMPLOYEE],
      ] as const
    ).map(([id, username, role]) => ({
      id,
      username,
      role,
      passwordHash,
      isActive: true,
      permissionProfile:
        role === Role.EMPLOYEE ? LEGACY_EMPLOYEE_PROFILE : null,
    }));

  const reference = (id: number | null) => {
    const user = users().find((candidate) => candidate.id === id);
    return user ? { id: user.id, username: user.username } : null;
  };
  const view = (row: Named) => ({
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    ...(row.sectorId !== undefined && {
      sector: { id: row.sectorId, name: sectors.find((s) => s.id === row.sectorId)?.name },
    }),
    creator: reference(row.creatorUserId),
    updater: reference(row.updaterUserId),
  });
  const duplicate = () =>
    new Prisma.PrismaClientKnownRequestError('unique', {
      code: 'P2002',
      clientVersion: 'test',
      meta: {},
    });

  /** In-memory table with the unique rule of the real one. */
  const table = (rows: () => Named[], sameScope: (a: Named, b: Named) => boolean) => ({
    findUnique: ({ where }: { where: { id: number } }) => {
      const row = rows().find(({ id }) => id === where.id);
      return Promise.resolve(row ? view(row) : null);
    },
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    create: ({ data }: { data: Omit<Named, 'id' | 'updaterUserId'> }) => {
      const row: Named = { ...data, id: rows().length + 1, updaterUserId: null };
      if (rows().some((other) => sameScope(other, row))) {
        return Promise.reject(duplicate());
      }
      rows().push(row);
      return Promise.resolve(view(row));
    },
    update: ({ where, data }: { where: { id: number }; data: Partial<Named> }) => {
      const row = rows().find(({ id }) => id === where.id)!;
      const next = { ...row };
      for (const [key, value] of Object.entries(data)) {
        if (value !== undefined) Object.assign(next, { [key]: value });
      }
      if (rows().some((other) => other.id !== row.id && sameScope(other, next))) {
        return Promise.reject(duplicate());
      }
      Object.assign(row, next);
      return Promise.resolve(view(row));
    },
  });

  const prisma = {
    user: {
      findUnique: ({ where }: { where: { id?: number; username?: string } }) =>
        Promise.resolve(
          users().find(
            ({ id, username }) => id === where.id || username === where.username,
          ) ?? null,
        ),
    },
    sector: table(
      () => sectors,
      (a, b) => a.name === b.name,
    ),
    category: table(
      () => categories,
      (a, b) => a.sectorId === b.sectorId && a.name === b.name,
    ),
  };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    const seed = (id: number, name: string, sectorId?: number): Named => ({
      id,
      name,
      isActive: true,
      ...(sectorId !== undefined && { sectorId }),
      creatorUserId: null,
      updaterUserId: null,
    });
    sectors = [seed(1, 'Preformados'), seed(2, 'Terminados Monolíticos')];
    categories = [seed(1, 'Aislantes', 2)];
    for (const model of [prisma.sector, prisma.category]) {
      model.findMany.mockReset().mockResolvedValue([]);
      model.count.mockReset().mockResolvedValue(0);
    }
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.register(
          parseEnv({
            NODE_ENV: 'test',
            DATABASE_URL: 'mysql://u:p@localhost:3310/db',
            JWT_SECRET: 'x'.repeat(32),
          }),
        ),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      ...APP_OPTIONS,
      logger: false,
    });
    setupApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const login = async (username: string) => {
    const response = await http()
      .post('/api/auth/login')
      .send({ username, password: PASSWORD })
      .expect(200);
    return (response.get('Set-Cookie') ?? []).join(';').split(';')[0] ?? '';
  };

  describe('access', () => {
    it.each(['/api/sectors', '/api/categories'])(
      'answers 401 to %s without a session',
      async (path) => {
        await http().get(path).expect(401);
      },
    );

    it('lets EMPLOYEE read but not write', async () => {
      const cookie = await login('employee');
      for (const path of ['sectors', 'categories']) {
        await http().get(`/api/${path}`).set('Cookie', cookie).expect(200);
        await http().get(`/api/${path}/1`).set('Cookie', cookie).expect(200);
        await http()
          .post(`/api/${path}`)
          .set('Cookie', cookie)
          .send({ name: 'X', sectorId: 1 })
          .expect(403);
        await http()
          .patch(`/api/${path}/1`)
          .set('Cookie', cookie)
          .send({ name: 'X' })
          .expect(403);
      }
      expect(sectors).toHaveLength(2);
    });

    it('has no delete routes', async () => {
      const cookie = await login('lacuna');
      await http().delete('/api/sectors/1').set('Cookie', cookie).expect(404);
      await http().delete('/api/categories/1').set('Cookie', cookie).expect(404);
    });
  });

  describe('sectors', () => {
    it('creates a trimmed, active sector and records the creator', async () => {
      const response = await http()
        .post('/api/sectors')
        .set('Cookie', await login('admin'))
        .send({ name: '  Terminados Básicos ' })
        .expect(201);
      expect(response.body).toEqual({
        id: 3,
        name: 'Terminados Básicos',
        isActive: true,
        creator: { id: 2, username: 'admin' },
        updater: null,
      });
    });

    it.each([
      {},
      { name: '   ' },
      { name: 'a'.repeat(101) },
      { name: 5 },
      { name: 'X', isActive: 'true' },
      { name: 'X', isActive: null },
      { name: 'X', creatorUserId: 1 },
    ])('rejects %j', async (body) => {
      await http()
        .post('/api/sectors')
        .set('Cookie', await login('lacuna'))
        .send(body)
        .expect(400);
      expect(sectors).toHaveLength(2);
    });

    it('reports a duplicate name on the name field', async () => {
      const response = await http()
        .post('/api/sectors')
        .set('Cookie', await login('lacuna'))
        .send({ name: 'Preformados' })
        .expect(409);
      expect(response.body).toMatchObject({ statusCode: 409, field: 'name' });
    });

    it('deactivates a sector and records the updater', async () => {
      const response = await http()
        .patch('/api/sectors/1')
        .set('Cookie', await login('admin'))
        .send({ isActive: false })
        .expect(200);
      expect(response.body).toMatchObject({
        name: 'Preformados',
        isActive: false,
        updater: { id: 2, username: 'admin' },
      });
    });

    it.each([
      ['99', 404],
      ['abc', 400],
    ])('answers PATCH /sectors/%s with %d', async (id, status) => {
      await http()
        .patch(`/api/sectors/${id}`)
        .set('Cookie', await login('lacuna'))
        .send({ name: 'X' })
        .expect(status);
    });
  });

  describe('categories', () => {
    it('creates a category in a sector', async () => {
      const response = await http()
        .post('/api/categories')
        .set('Cookie', await login('admin'))
        .send({ sectorId: 2, name: ' Grafitados ' })
        .expect(201);
      expect(response.body).toMatchObject({
        name: 'Grafitados',
        isActive: true,
        sector: { id: 2, name: 'Terminados Monolíticos' },
        creator: { id: 2, username: 'admin' },
      });
    });

    it('allows the same name in another sector, but not in the same one', async () => {
      const cookie = await login('lacuna');
      await http()
        .post('/api/categories')
        .set('Cookie', cookie)
        .send({ sectorId: 1, name: 'Aislantes' })
        .expect(201);
      const response = await http()
        .post('/api/categories')
        .set('Cookie', cookie)
        .send({ sectorId: 2, name: 'Aislantes' })
        .expect(409);
      expect(response.body).toMatchObject({ field: 'name' });
    });

    it('rejects an unknown sector on the sectorId field', async () => {
      const response = await http()
        .post('/api/categories')
        .set('Cookie', await login('lacuna'))
        .send({ sectorId: 99, name: 'X' })
        .expect(400);
      expect(response.body).toMatchObject({
        message: 'El sector seleccionado no existe.',
        field: 'sectorId',
      });
    });

    it.each([
      { name: 'X' },
      { sectorId: '2', name: 'X' },
      { sectorId: 0, name: 'X' },
      { sectorId: 1.5, name: 'X' },
      { sectorId: 2 ** 31, name: 'X' },
      { sectorId: 2 },
    ])('rejects %j', async (body) => {
      await http()
        .post('/api/categories')
        .set('Cookie', await login('lacuna'))
        .send(body)
        .expect(400);
      expect(categories).toHaveLength(1);
    });

    it('validates the list query', async () => {
      const cookie = await login('employee');
      await http()
        .get('/api/categories')
        .query({ sectorId: '2', search: ' monolíticos ' })
        .set('Cookie', cookie)
        .expect(200);
      for (const query of [{ sectorId: 'x' }, { sectorId: 0 }, { pageSize: 101 }]) {
        await http()
          .get('/api/categories')
          .query(query)
          .set('Cookie', cookie)
          .expect(400);
      }
    });
  });
});
