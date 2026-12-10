import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { ProductsService } from '../src/modules/catalog/products.service';
import { TagsService } from '../src/modules/catalog/tags.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { LEGACY_EMPLOYEE_PROFILE } from './permission-fixtures';

const PASSWORD = 'correct-password';

/** Routing, access and validation; the services have their own tests. */
describe('Classification tags HTTP API', () => {
  let app: NestExpressApplication;
  let passwordHash: string;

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

  const prisma = {
    user: {
      findUnique: ({ where }: { where: { id?: number; username?: string } }) =>
        Promise.resolve(
          users().find(
            ({ id, username }) =>
              id === where.id || username === where.username,
          ) ?? null,
        ),
    },
  };
  const tags = {
    list: jest.fn(),
    getDimension: jest.fn(),
    createDimension: jest.fn(),
    updateDimension: jest.fn(),
    reorderDimensions: jest.fn(),
    createTag: jest.fn(),
    listTags: jest.fn(),
    getTag: jest.fn(),
    createTagWithDimension: jest.fn(),
    updateTagWithDimension: jest.fn(),
    reorderTags: jest.fn(),
  };
  const products = {
    list: jest.fn(),
    get: jest.fn(),
    setTags: jest.fn(),
  };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    for (const mock of [...Object.values(tags), ...Object.values(products)]) {
      mock.mockReset().mockResolvedValue({});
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
      .overrideProvider(TagsService)
      .useValue(tags)
      .overrideProvider(ProductsService)
      .useValue(products)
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
    it.each(['/api/tag-dimensions', '/api/tag-dimensions/1'])(
      'answers 401 to %s without a session',
      async (path) => {
        await http().get(path).expect(401);
      },
    );

    it('lets EMPLOYEE read but not write', async () => {
      const cookie = await login('employee');
      await http().get('/api/tag-dimensions').set('Cookie', cookie).expect(200);
      await http()
        .get('/api/tag-dimensions/1')
        .set('Cookie', cookie)
        .expect(200);
      const writes = [
        http().post('/api/tag-dimensions').send({ name: 'Industria' }),
        http().patch('/api/tag-dimensions/1').send({ name: 'X' }),
        http()
          .put('/api/tag-dimensions/order')
          .send({ dimensionIds: [1] }),
        http().post('/api/tag-dimensions/1/tags').send({ name: 'Vidrio' }),
        http()
          .put('/api/tag-dimensions/1/tags/order')
          .send({ tagIds: [1] }),
        http().patch('/api/tags/1').send({ name: 'X' }),
        http()
          .put('/api/products/1/tags')
          .send({ tagIds: [1] }),
      ];
      for (const write of writes) {
        await write.set('Cookie', cookie).expect(403);
      }
      for (const mock of [
        tags.createDimension,
        tags.updateDimension,
        tags.reorderDimensions,
        tags.createTag,
        tags.reorderTags,
        tags.updateTagWithDimension,
        tags.createTagWithDimension,
        products.setTags,
      ]) {
        expect(mock).not.toHaveBeenCalled();
      }
    });

    it('lets ADMIN write and passes the actor along', async () => {
      const cookie = await login('admin');
      await http()
        .post('/api/tag-dimensions/5/tags')
        .set('Cookie', cookie)
        .send({ name: '  Vidrio  ' })
        .expect(201);
      expect(tags.createTag).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        5,
        { name: 'Vidrio' },
      );
      await http()
        .put('/api/tag-dimensions/order')
        .set('Cookie', cookie)
        .send({ dimensionIds: [3, 1, 2] })
        .expect(200);
      expect(tags.reorderDimensions).toHaveBeenCalledWith({
        dimensionIds: [3, 1, 2],
      });
      await http()
        .put('/api/products/7/tags')
        .set('Cookie', cookie)
        .send({ tagIds: [4, 9] })
        .expect(200);
      expect(products.setTags).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        7,
        { tagIds: [4, 9] },
      );
    });

    it('has no route to delete dimensions or tags', async () => {
      const cookie = await login('lacuna');
      await http()
        .delete('/api/tag-dimensions/1')
        .set('Cookie', cookie)
        .expect(404);
      await http().delete('/api/tags/1').set('Cookie', cookie).expect(404);
    });
  });

  describe('validation', () => {
    it('rejects empty or null names', async () => {
      const cookie = await login('admin');
      for (const body of [
        {},
        { name: '   ' },
        { name: null },
        { name: 'x'.repeat(101) },
      ]) {
        await http()
          .post('/api/tag-dimensions')
          .set('Cookie', cookie)
          .send(body)
          .expect(400);
      }
      await http()
        .patch('/api/tags/1')
        .set('Cookie', cookie)
        .send({ name: null })
        .expect(400);
      await http()
        .patch('/api/tag-dimensions/1')
        .set('Cookie', cookie)
        .send({ isActive: null })
        .expect(400);
      expect(tags.createDimension).not.toHaveBeenCalled();
      expect(tags.updateTagWithDimension).not.toHaveBeenCalled();
      expect(tags.updateDimension).not.toHaveBeenCalled();
    });

    it('rejects invalid tag id lists', async () => {
      const cookie = await login('admin');
      for (const tagIds of [
        undefined,
        'x',
        [0],
        [1.5],
        [2 ** 31],
        [null],
        Array(201).fill(1),
      ]) {
        await http()
          .put('/api/products/1/tags')
          .set('Cookie', cookie)
          .send({ tagIds })
          .expect(400);
      }
      expect(products.setTags).not.toHaveBeenCalled();
    });

    it('reads includeInactive as a boolean', async () => {
      const cookie = await login('employee');
      await http()
        .get('/api/tag-dimensions?includeInactive=true')
        .set('Cookie', cookie)
        .expect(200);
      expect(tags.list).toHaveBeenLastCalledWith({ includeInactive: true });
      await http()
        .get('/api/tag-dimensions?includeInactive=yes')
        .set('Cookie', cookie)
        .expect(400);
    });

    it('filters the product list by comma-separated tags', async () => {
      const cookie = await login('employee');
      await http()
        .get('/api/products?tagIds=3,7')
        .set('Cookie', cookie)
        .expect(200);
      expect(products.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ tagIds: [3, 7] }),
      );
      for (const query of ['tagIds=', 'tagIds=%20']) {
        await http()
          .get(`/api/products?${query}`)
          .set('Cookie', cookie)
          .expect(200);
        const calls = products.list.mock.calls as [{ tagIds?: unknown }][];
        expect(calls.at(-1)![0].tagIds).toBeUndefined();
      }
      for (const query of [
        'tagIds=a',
        'tagIds=3,,7',
        'tagIds=0',
        'tagIds=3&tagIds=7',
        `tagIds=${Array.from({ length: 21 }, (_, i) => i + 1).join(',')}`,
      ]) {
        await http()
          .get(`/api/products?${query}`)
          .set('Cookie', cookie)
          .expect(400);
      }
    });
  });

  describe('flat tag list', () => {
    it('answers 401 without a session', async () => {
      await http().get('/api/tags').expect(401);
      await http().post('/api/tags').send({ name: 'X' }).expect(401);
    });

    it('lets EMPLOYEE list and read, not create', async () => {
      const cookie = await login('employee');
      await http()
        .get(
          '/api/tags?search=%20red%20&dimensionId=3&isActive=false&page=2&pageSize=10',
        )
        .set('Cookie', cookie)
        .expect(200);
      expect(tags.listTags).toHaveBeenLastCalledWith({
        search: 'red',
        dimensionId: 3,
        isActive: false,
        page: 2,
        pageSize: 10,
        sortBy: 'order',
        sortDir: 'asc',
      });
      await http()
        .get('/api/tags?sortBy=dimension&sortDir=desc')
        .set('Cookie', cookie)
        .expect(200);
      expect(tags.listTags).toHaveBeenLastCalledWith(
        expect.objectContaining({ sortBy: 'dimension', sortDir: 'desc' }),
      );
      const detail = {
        id: 4,
        name: 'Vidrio',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T11:30:00.000Z',
        creator: { id: 1, firstName: null, lastName: null, username: 'master' },
        updater: {
          id: 2,
          firstName: 'Ana',
          lastName: 'Pérez',
          username: 'ana',
        },
      };
      tags.getTag.mockResolvedValueOnce(detail);
      // EMPLOYEE also sees who created and last edited the tag.
      const response = await http()
        .get('/api/tags/4')
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body).toEqual(detail);
      expect(tags.getTag).toHaveBeenCalledWith(4);
      await http()
        .post('/api/tags')
        .set('Cookie', cookie)
        .send({ name: 'Vidrio', dimensionId: 1 })
        .expect(403);
      expect(tags.createTagWithDimension).not.toHaveBeenCalled();
    });

    it.each([
      'isActive=yes',
      'dimensionId=0',
      'dimensionId=x',
      'pageSize=101',
      'sortBy=name',
      'sortBy=',
      'sortDir=up',
      'sortDir=DESC',
    ])('rejects the list query %s', async (query) => {
      const cookie = await login('employee');
      await http().get(`/api/tags?${query}`).set('Cookie', cookie).expect(400);
      expect(tags.listTags).not.toHaveBeenCalled();
    });

    it('creates and moves tags with an existing or new dimension', async () => {
      const cookie = await login('admin');
      await http()
        .post('/api/tags')
        .set('Cookie', cookie)
        .send({ name: ' Vidrio ', dimensionName: '  Industria nueva ' })
        .expect(201);
      expect(tags.createTagWithDimension).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        { name: 'Vidrio', dimensionName: 'Industria nueva' },
      );
      await http()
        .patch('/api/tags/9')
        .set('Cookie', cookie)
        .send({ dimensionId: 4, isActive: false })
        .expect(200);
      expect(tags.updateTagWithDimension).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        9,
        { dimensionId: 4, isActive: false },
      );
    });

    it.each([
      { name: 'Vidrio', dimensionId: null },
      { name: 'Vidrio', dimensionId: 0 },
      { name: 'Vidrio', dimensionId: '3' },
      { name: 'Vidrio', dimensionName: '   ' },
      { name: 'Vidrio', dimensionName: null },
      { name: 'Vidrio', dimensionName: 'x'.repeat(101) },
      { dimensionId: 3 },
    ])('rejects the tag body %j', async (body) => {
      const cookie = await login('admin');
      await http()
        .post('/api/tags')
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(tags.createTagWithDimension).not.toHaveBeenCalled();
    });
  });
});
