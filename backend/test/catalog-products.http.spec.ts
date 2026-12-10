import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { ProductsService } from '../src/modules/catalog/products.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { LEGACY_EMPLOYEE_PROFILE } from './permission-fixtures';

const PASSWORD = 'correct-password';

/** Routing, access and validation; the services have their own tests. */
describe('Products HTTP API', () => {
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
            ({ id, username }) => id === where.id || username === where.username,
          ) ?? null,
        ),
    },
  };
  const products = {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    listRevisions: jest.fn(),
    getRevision: jest.fn(),
    createRevision: jest.fn(),
    saveRevision: jest.fn(),
  };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    for (const mock of Object.values(products)) {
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


  const revision = {
    number: 1,
    date: '2021-05-11',
    values: [
      { attributeId: 1, text: 'Hormigón refractario' },
      { attributeId: 2, optionId: 22 },
      { attributeId: 3, text: '> 80', condition: null },
      { attributeId: 4, points: [{ temperature: 110, text: '> 60' }, { text: '71' }] },
    ],
  };
  const valid = { name: 'SUPERFLOW 80 FM', code: 'M584', categoryId: 5, revision };

  describe('access', () => {
    it.each(['/api/products', '/api/products/1', '/api/products/1/revisions', '/api/products/1/revisions/1'])(
      'answers 401 to %s without a session',
      async (path) => {
        await http().get(path).expect(401);
      },
    );

    it('lets EMPLOYEE read but not write', async () => {
      const cookie = await login('employee');
      for (const path of [
        '/api/products',
        '/api/products/1',
        '/api/products/1/revisions',
        '/api/products/1/revisions/1',
      ]) {
        await http().get(path).set('Cookie', cookie).expect(200);
      }
      await http().post('/api/products').set('Cookie', cookie).send(valid).expect(403);
      await http().patch('/api/products/1').set('Cookie', cookie).send({ name: 'X' }).expect(403);
      await http()
        .post('/api/products/1/revisions')
        .set('Cookie', cookie)
        .send({ number: 2, date: '2026-12-07', detail: 'x', values: [] })
        .expect(403);
      await http()
        .put('/api/products/1/revisions/1')
        .set('Cookie', cookie)
        .send({ date: '2026-12-07', values: [] })
        .expect(403);
      for (const mock of [
        products.create,
        products.update,
        products.createRevision,
        products.saveRevision,
      ]) {
        expect(mock).not.toHaveBeenCalled();
      }
    });

    it('lets ADMIN write and passes the actor and parameters along', async () => {
      const cookie = await login('admin');
      await http().post('/api/products').set('Cookie', cookie).send(valid).expect(201);
      expect(products.create.mock.calls[0]).toMatchObject([
        { id: 2 },
        { code: 'M584', revision: { number: 1 } },
      ]);
      await http()
        .put('/api/products/9/revisions/3')
        .set('Cookie', cookie)
        .send({ date: '2026-12-07', values: revision.values })
        .expect(200);
      expect(products.saveRevision).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        9,
        3,
        expect.objectContaining({ date: '2026-12-07' }),
      );
      await http()
        .post('/api/products/9/revisions')
        .set('Cookie', cookie)
        .send({
          number: 4,
          date: '2026-12-07',
          detail: '  Cambio de proveedor.  ',
          values: [{ attributeId: 3, text: ' > 80 ', condition: ' 5 hs ' }],
        })
        .expect(201);
      expect(products.createRevision).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        9,
        {
          number: 4,
          date: '2026-12-07',
          detail: 'Cambio de proveedor.',
          values: [{ attributeId: 3, text: '> 80', condition: '5 hs' }],
        },
      );
    });

    it('has no route to delete products or revisions', async () => {
      const cookie = await login('lacuna');
      await http().delete('/api/products/1').set('Cookie', cookie).expect(404);
      await http().delete('/api/products/1/revisions/1').set('Cookie', cookie).expect(404);
    });
  });

  describe('validation', () => {
    it('trims the input', async () => {
      await http()
        .post('/api/products')
        .set('Cookie', await login('lacuna'))
        .send({
          ...valid,
          name: ' SUPERFLOW 80 FM ',
          code: ' M584 ',
          revision: {
            ...revision,
            values: [{ attributeId: 3, text: ' > 80 ', condition: ' 5 hs ' }],
          },
        })
        .expect(201);
      expect((products.create.mock.calls as unknown[][])[0]?.[1]).toMatchObject({
        name: 'SUPERFLOW 80 FM',
        code: 'M584',
        revision: { values: [{ text: '> 80', condition: '5 hs' }] },
      });
    });

    it.each([
      { ...valid, code: '' },
      { ...valid, code: 'x'.repeat(21) },
      { ...valid, categoryId: '5' },
      { ...valid, revision: undefined },
      { ...valid, revision: { ...revision, number: -1 } },
      { ...valid, revision: { ...revision, number: 10000 } },
      { ...valid, revision: { ...revision, date: '11/05/2021' } },
      { ...valid, revision: { ...revision, values: 'x' } },
      { ...valid, revision: { ...revision, values: [{ text: 'x' }] } },
      { ...valid, revision: { ...revision, values: [{ attributeId: 1, text: 5 }] } },
      { ...valid, revision: { ...revision, values: [{ attributeId: 1, text: 'x'.repeat(5001) }] } },
      { ...valid, revision: { ...revision, values: [{ attributeId: 3, text: '1', condition: 'x'.repeat(101) }] } },
      { ...valid, revision: { ...revision, values: [{ attributeId: 4, points: [{ text: '' }] }] } },
      { ...valid, revision: { ...revision, values: [{ attributeId: 4, points: [{ temperature: 1.5, text: '1' }] }] } },
      { ...valid, revision: { ...revision, values: [{ attributeId: 4, points: [{ text: 'x'.repeat(51) }] }] } },
      {
        ...valid,
        revision: {
          ...revision,
          values: [{ attributeId: 4, points: Array.from({ length: 21 }, (_, i) => ({ temperature: i, text: '1' })) }],
        },
      },
      { ...valid, revision: { ...revision, detail: 'x'.repeat(1001) } },
      { ...valid, creatorUserId: 1 },
    ])('rejects product %j', async (body) => {
      await http()
        .post('/api/products')
        .set('Cookie', await login('lacuna'))
        .send(body)
        .expect(400);
      expect(products.create).not.toHaveBeenCalled();
    });

    it.each([
      ['patch', '/api/products/1', { name: null }],
      ['patch', '/api/products/1', { revision }],
      ['patch', '/api/products/abc', { name: 'X' }],
      ['post', '/api/products/1/revisions', { number: 2 }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', values: [] }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: '   ', values: [] }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: 'x'.repeat(1001), values: [] }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: 'x' }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: 'x', values: 'x' }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: 'x', values: [{ text: 'x' }] }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: 'x', values: [{ attributeId: 1, text: 5 }] }],
      ['post', '/api/products/1/revisions', { number: 2, date: '2026-12-07', detail: 'x', values: [{ attributeId: 4, points: [{ text: '' }] }] }],
      ['post', '/api/products/1/revisions', { number: 0.5, date: '2026-12-07', detail: 'x', values: [] }],
      ['put', '/api/products/1/revisions/1', { date: '2026-12-07', values: [], detail: 'x'.repeat(1001) }],
      ['put', '/api/products/1/revisions/1', { date: '2026-12-07', values: [], detail: 5 }],
      ['put', '/api/products/1/revisions/1', { date: '2026-12-07' }],
      ['put', '/api/products/1/revisions/abc', { date: '2026-12-07', values: [] }],
    ] as const)('rejects %s %s %j', async (method, path, body) => {
      const server = http();
      await server[method](path)
        .set('Cookie', await login('lacuna'))
        .send(body)
        .expect(400);
      expect(products.createRevision).not.toHaveBeenCalled();
    });

    it('explains that a new revision needs a detail', async () => {
      const response = await http()
        .post('/api/products/1/revisions')
        .set('Cookie', await login('lacuna'))
        .send({ number: 2, date: '2026-12-07', detail: '  ', values: [] })
        .expect(400);
      expect(JSON.stringify(response.body)).toContain('Indique el motivo de la nueva revisión.');
      expect(products.createRevision).not.toHaveBeenCalled();
    });

    it('validates the list query', async () => {
      const cookie = await login('employee');
      await http()
        .get('/api/products')
        .query({ search: 'superflow', sectorId: 4, categoryId: 5 })
        .set('Cookie', cookie)
        .expect(200);
      expect(products.list).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'superflow', sectorId: 4, categoryId: 5 }),
      );
      for (const query of [{ sectorId: 'x' }, { categoryId: 0 }, { pageSize: 101 }]) {
        await http().get('/api/products').query(query).set('Cookie', cookie).expect(400);
      }
    });
  });
});
