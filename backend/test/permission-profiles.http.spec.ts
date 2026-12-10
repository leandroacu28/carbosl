import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PermissionLevel, PermissionSection, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { ProductsService } from '../src/modules/catalog/products.service';
import { SelectorService } from '../src/modules/catalog/selector.service';
import { PermissionProfilesService } from '../src/modules/permission-profiles/permission-profiles.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  LEGACY_EMPLOYEE_LEVELS,
  LEGACY_EMPLOYEE_PROFILE,
  profileWith,
} from './permission-fixtures';

const PASSWORD = 'correct-password';

type Levels = Partial<Record<PermissionSection, PermissionLevel>>;

describe('Permission profiles HTTP API', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  /** Profile of the user "employee"; changed by the tests. */
  let employeeProfile: ReturnType<typeof profileWith> | null;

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
      permissionProfile: role === Role.EMPLOYEE ? employeeProfile : null,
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
  const profiles = {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };
  const products = {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
  };
  const selector = { search: jest.fn() };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    employeeProfile = LEGACY_EMPLOYEE_PROFILE;
    for (const mock of [
      ...Object.values(profiles),
      ...Object.values(products),
      selector.search,
    ]) {
      mock.mockReset().mockResolvedValue({ id: 1 });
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
      .overrideProvider(PermissionProfilesService)
      .useValue(profiles)
      .overrideProvider(ProductsService)
      .useValue(products)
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

  const matrix = { ...LEGACY_EMPLOYEE_LEVELS, PRODUCTS: 'FULL' };
  const valid = { name: '  Ventas  ', permissions: matrix };

  describe('access', () => {
    it('answers 401 without a session', async () => {
      await http().get('/api/permission-profiles').expect(401);
    });

    it.each(['lacuna', 'admin'])(
      'lets %s manage profiles',
      async (username) => {
        const cookie = await login(username);
        await http()
          .get('/api/permission-profiles')
          .set('Cookie', cookie)
          .expect(200);
        await http()
          .get('/api/permission-profiles/1')
          .set('Cookie', cookie)
          .expect(200);
        await http()
          .post('/api/permission-profiles')
          .set('Cookie', cookie)
          .send(valid)
          .expect(201);
        await http()
          .patch('/api/permission-profiles/1')
          .set('Cookie', cookie)
          .send({ isActive: false })
          .expect(200);
      },
    );

    it('answers 403 to an EMPLOYEE even with FULL everywhere', async () => {
      employeeProfile = profileWith(
        Object.fromEntries(
          Object.values(PermissionSection).map((section) => [section, 'FULL']),
        ),
      );
      const cookie = await login('employee');
      await http()
        .get('/api/permission-profiles')
        .set('Cookie', cookie)
        .expect(403);
      await http()
        .get('/api/permission-profiles/1')
        .set('Cookie', cookie)
        .expect(403);
      await http()
        .post('/api/permission-profiles')
        .set('Cookie', cookie)
        .send(valid)
        .expect(403);
      await http()
        .patch('/api/permission-profiles/1')
        .set('Cookie', cookie)
        .send({ isActive: false })
        .expect(403);
      expect(profiles.create).not.toHaveBeenCalled();
      expect(profiles.update).not.toHaveBeenCalled();
    });

    it('has no delete route', async () => {
      const cookie = await login('lacuna');
      await http()
        .delete('/api/permission-profiles/1')
        .set('Cookie', cookie)
        .expect(404);
    });
  });

  describe('list and detail', () => {
    it('parses the state filter and the page', async () => {
      const cookie = await login('admin');
      await http()
        .get('/api/permission-profiles')
        .query({ isActive: 'false', search: ' ven ' })
        .set('Cookie', cookie)
        .expect(200);
      expect(profiles.list).toHaveBeenCalledWith({
        page: 1,
        pageSize: 20,
        search: 'ven',
        isActive: false,
      });
    });

    it.each([{ isActive: 'yes' }, { pageSize: 101 }, { unknown: 1 }])(
      'rejects the query %j',
      async (query) => {
        const cookie = await login('admin');
        await http()
          .get('/api/permission-profiles')
          .query(query)
          .set('Cookie', cookie)
          .expect(400);
      },
    );

    it('answers 400 to a non-numeric id', async () => {
      const cookie = await login('admin');
      await http()
        .get('/api/permission-profiles/abc')
        .set('Cookie', cookie)
        .expect(400);
    });
  });

  describe('create', () => {
    it('trims the name and passes the matrix along', async () => {
      const cookie = await login('admin');
      await http()
        .post('/api/permission-profiles')
        .set('Cookie', cookie)
        .send(valid)
        .expect(201);
      expect(profiles.create).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2, role: Role.ADMIN }),
        expect.objectContaining({ name: 'Ventas', permissions: matrix }),
      );
    });

    const missing: Partial<typeof matrix> = { ...matrix };
    delete missing.USERS;
    it.each([
      ['a blank name', { name: '   ' }],
      ['a long name', { name: 'a'.repeat(101) }],
      ['no matrix', { permissions: undefined }],
      ['a null matrix', { permissions: null }],
      ['a list', { permissions: [{ section: 'USERS', level: 'FULL' }] }],
      ['a missing section', { permissions: missing }],
      ['an unknown section', { permissions: { ...matrix, PROFILES: 'FULL' } }],
      ['an unknown level', { permissions: { ...matrix, TAGS: 'WRITE' } }],
      ['a null level', { permissions: { ...matrix, TAGS: null } }],
      ['a null state', { isActive: null }],
      ['an audit field', { creatorUserId: 1 }],
    ])('rejects %s', async (_name, changes) => {
      const cookie = await login('admin');
      await http()
        .post('/api/permission-profiles')
        .set('Cookie', cookie)
        .send({ ...valid, ...changes })
        .expect(400);
      expect(profiles.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('accepts a partial edit and a whole new matrix', async () => {
      const cookie = await login('admin');
      await http()
        .patch('/api/permission-profiles/4')
        .set('Cookie', cookie)
        .send({ isActive: true })
        .expect(200);
      await http()
        .patch('/api/permission-profiles/4')
        .set('Cookie', cookie)
        .send({ permissions: matrix })
        .expect(200);
      expect(profiles.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 2 }),
        4,
        { permissions: matrix },
      );
    });

    it.each([
      { permissions: null },
      { permissions: { PRODUCTS: 'FULL' } },
      { name: null },
      { name: '' },
    ])('rejects %j', async (body) => {
      const cookie = await login('admin');
      await http()
        .patch('/api/permission-profiles/4')
        .set('Cookie', cookie)
        .send(body)
        .expect(400);
      expect(profiles.update).not.toHaveBeenCalled();
    });
  });

  describe('section access of an EMPLOYEE', () => {
    const asEmployee = async (levels: Levels, isActive = true) => {
      employeeProfile = profileWith(levels, isActive);
      return login('employee');
    };
    const newProduct = {
      name: 'X',
      code: 'A1',
      categoryId: 1,
      revision: { number: 1, date: '2021-05-11', values: [] },
    };

    it('answers 403 everywhere in a NONE section', async () => {
      const cookie = await asEmployee({ PRODUCTS: 'NONE' });
      await http().get('/api/products').set('Cookie', cookie).expect(403);
      await http().get('/api/products/1').set('Cookie', cookie).expect(403);
      expect(products.list).not.toHaveBeenCalled();
    });

    it('lets READ read but not write', async () => {
      const cookie = await asEmployee({ PRODUCTS: 'READ' });
      await http().get('/api/products').set('Cookie', cookie).expect(200);
      await http()
        .post('/api/products')
        .set('Cookie', cookie)
        .send(newProduct)
        .expect(403);
      expect(products.create).not.toHaveBeenCalled();
    });

    it('lets FULL write', async () => {
      const cookie = await asEmployee({ PRODUCTS: 'FULL' });
      await http()
        .post('/api/products')
        .set('Cookie', cookie)
        .send(newProduct)
        .expect(201);
      expect(products.create).toHaveBeenCalled();
    });

    it('counts the selector search as a read', async () => {
      const cookie = await asEmployee({ SELECTOR: 'READ' });
      await http()
        .post('/api/selector/search')
        .set('Cookie', cookie)
        .send({})
        .expect(200);
      employeeProfile = profileWith({ SELECTOR: 'NONE' });
      await http()
        .post('/api/selector/search')
        .set('Cookie', cookie)
        .send({})
        .expect(403);
    });

    it('applies an inactive profile at once, without signing in again', async () => {
      const cookie = await asEmployee({ PRODUCTS: 'FULL' });
      await http().get('/api/products').set('Cookie', cookie).expect(200);
      employeeProfile = profileWith({ PRODUCTS: 'FULL' }, false);
      await http().get('/api/products').set('Cookie', cookie).expect(403);
      const me = await http()
        .get('/api/auth/me')
        .set('Cookie', cookie)
        .expect(200);
      expect((me.body as { permissions: object }).permissions).toMatchObject({ PRODUCTS: 'NONE' });
    });

    it('keeps the old EMPLOYEE access with the inherited profile', async () => {
      const cookie = await login('employee');
      await http().get('/api/products').set('Cookie', cookie).expect(200);
      await http()
        .post('/api/products')
        .set('Cookie', cookie)
        .send(newProduct)
        .expect(403);
      await http()
        .post('/api/selector/search')
        .set('Cookie', cookie)
        .send({})
        .expect(200);
      await http().get('/api/users').set('Cookie', cookie).expect(403);
    });
  });
});
