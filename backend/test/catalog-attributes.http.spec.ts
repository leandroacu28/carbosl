import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { AttributesService } from '../src/modules/catalog/attributes.service';
import { SectorTemplatesService } from '../src/modules/catalog/sector-templates.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { LEGACY_EMPLOYEE_PROFILE } from './permission-fixtures';

const PASSWORD = 'correct-password';

/** Routing, access and validation; the services have their own tests. */
describe('Attributes and sector templates HTTP API', () => {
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
  const attributes = {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };
  const templates = {
    get: jest.fn(),
    available: jest.fn(),
    add: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    reorder: jest.fn(),
  };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    for (const mock of [...Object.values(attributes), ...Object.values(templates)]) {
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
      .overrideProvider(AttributesService)
      .useValue(attributes)
      .overrideProvider(SectorTemplatesService)
      .useValue(templates)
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

  const valid = {
    name: 'Liga',
    block: 'HEADER',
    valueType: 'OPTION',
    options: [{ value: 'cerámica' }],
  };

  describe('access', () => {
    it.each([
      '/api/attributes',
      '/api/attributes/1',
      '/api/sectors/1/attributes',
      '/api/sectors/1/attributes/available',
    ])('answers 401 to %s without a session', async (path) => {
      await http().get(path).expect(401);
    });

    it('lets EMPLOYEE read but not write', async () => {
      const cookie = await login('employee');
      for (const path of [
        '/api/attributes',
        '/api/attributes/1',
        '/api/sectors/1/attributes',
        '/api/sectors/1/attributes/available',
      ]) {
        await http().get(path).set('Cookie', cookie).expect(200);
      }
      await http().post('/api/attributes').set('Cookie', cookie).send(valid).expect(403);
      await http()
        .patch('/api/attributes/1')
        .set('Cookie', cookie)
        .send({ name: 'X' })
        .expect(403);
      await http()
        .post('/api/sectors/1/attributes')
        .set('Cookie', cookie)
        .send({ attributeId: 1 })
        .expect(403);
      await http()
        .patch('/api/sectors/1/attributes/1')
        .set('Cookie', cookie)
        .send({ required: true })
        .expect(403);
      await http()
        .put('/api/sectors/1/attributes/order')
        .set('Cookie', cookie)
        .send({ attributeIds: [1] })
        .expect(403);
      await http().delete('/api/sectors/1/attributes/1').set('Cookie', cookie).expect(403);
      for (const mock of [
        attributes.create,
        attributes.update,
        templates.add,
        templates.update,
        templates.reorder,
        templates.remove,
      ]) {
        expect(mock).not.toHaveBeenCalled();
      }
    });

    it('lets ADMIN write and passes the actor along', async () => {
      const cookie = await login('admin');
      await http().post('/api/attributes').set('Cookie', cookie).send(valid).expect(201);
      expect(attributes.create).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        expect.objectContaining({ name: 'Liga', options: [{ value: 'cerámica' }] }),
      );
      await http().delete('/api/sectors/4/attributes/7').set('Cookie', cookie).expect(200);
      expect(templates.remove).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        4,
        7,
      );
      await http()
        .put('/api/sectors/4/attributes/order')
        .set('Cookie', cookie)
        .send({ attributeIds: [9, 7] })
        .expect(200);
      expect(templates.reorder).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2 }),
        4,
        { attributeIds: [9, 7] },
      );
    });

    it('has no route to delete attributes', async () => {
      const cookie = await login('lacuna');
      await http().delete('/api/attributes/1').set('Cookie', cookie).expect(404);
    });
  });

  describe('validation', () => {
    it('trims the input', async () => {
      await http()
        .post('/api/attributes')
        .set('Cookie', await login('lacuna'))
        .send({ ...valid, name: ' Liga ', unit: ' ºC ', options: [{ value: ' agua ' }] })
        .expect(201);
      expect(attributes.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          name: 'Liga',
          unit: 'ºC',
          options: [{ value: 'agua' }],
        }),
      );
    });

    it.each([
      { ...valid, block: 'FOOTER' },
      { ...valid, valueType: 'DATE' },
      { ...valid, unit: 'x'.repeat(31) },
      { ...valid, unit: null },
      { ...valid, filterable: 'yes' },
      { ...valid, options: 'cerámica' },
      { ...valid, options: [{ value: '  ' }] },
      { ...valid, options: [{ value: 'x', position: 1 }] },
      { ...valid, options: [{ id: 0, value: 'x' }] },
      { ...valid, options: Array.from({ length: 101 }, (_, i) => ({ value: `o${i}` })) },
      { ...valid, creatorUserId: 1 },
      { name: 'Liga' },
    ])('rejects attribute %j', async (body) => {
      await http()
        .post('/api/attributes')
        .set('Cookie', await login('lacuna'))
        .send(body)
        .expect(400);
      expect(attributes.create).not.toHaveBeenCalled();
    });

    it('validates the list query', async () => {
      const cookie = await login('employee');
      await http()
        .get('/api/attributes')
        .query({ block: 'HEADER', valueType: 'NUMBER', search: 'liga' })
        .set('Cookie', cookie)
        .expect(200);
      for (const query of [{ block: 'X' }, { valueType: 'x' }, { pageSize: 0 }]) {
        await http().get('/api/attributes').query(query).set('Cookie', cookie).expect(400);
      }
    });

    it.each([
      ['post', '/api/sectors/1/attributes', { attributeId: '1' }],
      ['post', '/api/sectors/1/attributes', { attributeId: 1, required: 'no' }],
      ['post', '/api/sectors/1/attributes', {}],
      ['patch', '/api/sectors/1/attributes/1', {}],
      ['patch', '/api/sectors/1/attributes/1', { required: null }],
      ['put', '/api/sectors/1/attributes/order', { attributeIds: [1, 'x'] }],
      ['put', '/api/sectors/1/attributes/order', { attributeIds: 1 }],
      ['put', '/api/sectors/1/attributes/order', { attributeIds: [0] }],
      ['post', '/api/sectors/abc/attributes', { attributeId: 1 }],
      ['delete', '/api/sectors/1/attributes/abc', undefined],
    ] as const)('rejects %s %s %j', async (method, path, body) => {
      const server = http();
      await server[method](path)
        .set('Cookie', await login('lacuna'))
        .send(body)
        .expect(400);
    });
  });
});
