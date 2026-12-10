import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { SelectorService } from '../src/modules/catalog/selector.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { LEGACY_EMPLOYEE_PROFILE } from './permission-fixtures';

const PASSWORD = 'correct-password';

/** Routing, access and validation; the service has its own tests. */
describe('Product selector HTTP API', () => {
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
  const selector = { search: jest.fn() };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    selector.search.mockReset().mockResolvedValue({ items: [], total: 0 });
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
      .overrideProvider(SelectorService)
      .useValue(selector)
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
  const search = (cookie: string, body: unknown) =>
    http()
      .post('/api/selector/search')
      .set('Cookie', cookie)
      .send(body as object);

  it('answers 401 without a session', async () => {
    await http().post('/api/selector/search').send({}).expect(401);
    expect(selector.search).not.toHaveBeenCalled();
  });

  it.each(['lacuna', 'admin', 'employee'])(
    'lets %s search with 200 and no caching',
    async (username) => {
      const cookie = await login(username);
      const response = await search(cookie, {}).expect(200);
      expect(response.get('Cache-Control')).toBe('no-store');
      expect(response.body).toEqual({ items: [], total: 0 });
    },
  );

  it('passes the interview data along', async () => {
    const cookie = await login('employee');
    await search(cookie, {
      search: '  carbo  ',
      sectorIds: [2],
      categoryIds: [5],
      tagIds: [3, 7],
      numeric: [{ attributeId: 17, min: 1600 }],
      options: [{ attributeId: 3, optionIds: [1, 2] }],
      page: 2,
      pageSize: 50,
    }).expect(200);
    expect(selector.search).toHaveBeenCalledWith({
      search: 'carbo',
      sectorIds: [2],
      categoryIds: [5],
      tagIds: [3, 7],
      numeric: [{ attributeId: 17, min: 1600 }],
      options: [{ attributeId: 3, optionIds: [1, 2] }],
      page: 2,
      pageSize: 50,
    });
  });

  it('accepts decimal, negative and null bounds', async () => {
    const cookie = await login('employee');
    await search(cookie, {
      numeric: [
        { attributeId: 9, min: -0.2, max: 2.95 },
        { attributeId: 10, min: null, max: null },
      ],
    }).expect(200);
  });

  it.each([
    ['an unknown field', { foo: 1 }],
    ['a non-text search', { search: 5 }],
    ['a long search', { search: 'x'.repeat(101) }],
    ['ids that are not a list', { tagIds: 3 }],
    ['invalid ids', { sectorIds: [0] }],
    ['decimal ids', { categoryIds: [1.5] }],
    ['huge ids', { tagIds: [2 ** 31] }],
    ['too many ids', { tagIds: Array(51).fill(1) }],
    ['a numeric filter without attribute', { numeric: [{ min: 1 }] }],
    ['a text bound', { numeric: [{ attributeId: 1, min: '1600' }] }],
    ['a huge bound', { numeric: [{ attributeId: 1, max: 1e11 }] }],
    ['an unknown filter field', { numeric: [{ attributeId: 1, value: 1 }] }],
    ['an option filter without options', { options: [{ attributeId: 1 }] }],
    ['an empty option list', { options: [{ attributeId: 1, optionIds: [] }] }],
    ['invalid option ids', { options: [{ attributeId: 1, optionIds: [0] }] }],
    ['a page size of 10', { pageSize: 10 }],
    ['a page size of 200', { pageSize: 200 }],
    ['page 0', { page: 0 }],
    ['a text page', { page: '2' }],
    [
      'too many numeric filters',
      { numeric: Array.from({ length: 31 }, (_v, i) => ({ attributeId: i + 1 })) },
    ],
  ])('rejects %s', async (_name, body) => {
    const cookie = await login('employee');
    await search(cookie, body).expect(400);
    expect(selector.search).not.toHaveBeenCalled();
  });

  it('has no GET route', async () => {
    const cookie = await login('employee');
    await http().get('/api/selector/search').set('Cookie', cookie).expect(404);
  });
});
