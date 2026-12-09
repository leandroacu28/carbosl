import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';

const PASSWORD = 'correct-password';

interface Row {
  id: number;
  firstName: string | null;
  lastName: string | null;
  dni: string | null;
  username: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  creatorUserId: number | null;
  updaterUserId: number | null;
}

describe('Users HTTP API', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  let rows: Row[];

  const pick = (row: Row, select?: Record<string, unknown>): object => {
    if (!select) return { ...row };
    const reference = (id: number | null) => {
      const user = rows.find((candidate) => candidate.id === id);
      return user ? { id: user.id, username: user.username } : null;
    };
    const full: Record<string, unknown> = {
      ...row,
      creator: reference(row.creatorUserId),
      updater: reference(row.updaterUserId),
    };
    return Object.fromEntries(Object.keys(select).map((key) => [key, full[key]]));
  };

  const assertUnique = (id: number, data: Partial<Row>) => {
    for (const field of ['username', 'dni'] as const) {
      const value = data[field];
      if (value && rows.some((row) => row.id !== id && row[field] === value)) {
        // The shape reported by the MySQL connector.
        throw new Prisma.PrismaClientKnownRequestError('unique', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { modelName: 'User', target: `User_${field}_key` },
        });
      }
    }
  };

  const prisma = {
    user: {
      findUnique: ({
        where,
        select,
      }: {
        where: { id?: number; username?: string };
        select?: Record<string, unknown>;
      }) => {
        const row = rows.find(
          ({ id, username }) => id === where.id || username === where.username,
        );
        return Promise.resolve(row ? pick(row, select) : null);
      },
      findMany: jest.fn(),
      count: jest.fn(),
      create: async ({
        data,
        select,
      }: {
        data: Partial<Row>;
        select: Record<string, unknown>;
      }) => {
        assertUnique(0, data);
        const row = { ...newRow(rows.length + 1, 'x', Role.EMPLOYEE), ...data };
        rows.push(row);
        return Promise.resolve(pick(row, select));
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: number; role: Role };
        data: Partial<Row>;
      }) => {
        const row = rows.find(
          ({ id, role }) => id === where.id && role === where.role,
        );
        if (!row) return Promise.resolve({ count: 0 });
        assertUnique(row.id, data);
        for (const [key, value] of Object.entries(data)) {
          if (value !== undefined) Object.assign(row, { [key]: value });
        }
        return Promise.resolve({ count: 1 });
      },
    },
  };

  const newRow = (id: number, username: string, role: Role): Row => ({
    id,
    firstName: null,
    lastName: null,
    dni: null,
    username,
    passwordHash,
    role,
    isActive: true,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    creatorUserId: null,
    updaterUserId: null,
  });

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    rows = [
      newRow(1, 'lacuna', Role.MASTER),
      newRow(2, 'admin', Role.ADMIN),
      newRow(3, 'employee', Role.EMPLOYEE),
    ];
    prisma.user.findMany.mockReset().mockResolvedValue([]);
    prisma.user.count.mockReset().mockResolvedValue(0);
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
  const cookieOf = (response: request.Response): string =>
    (response.get('Set-Cookie') ?? []).join(';').split(';')[0] ?? '';
  const login = async (username: string, password = PASSWORD) =>
    cookieOf(
      await http()
        .post('/api/auth/login')
        .send({ username, password })
        .expect(200),
    );
  const me = (cookie: string) => http().get('/api/auth/me').set('Cookie', cookie);
  const post = (cookie: string, body: object) =>
    http().post('/api/users').set('Cookie', cookie).send(body);
  const patch = (cookie: string, id: number, body: object) =>
    http().patch(`/api/users/${id}`).set('Cookie', cookie).send(body);

  const valid = {
    firstName: ' Ana ',
    lastName: 'Pérez',
    dni: '30.123.456',
    username: ' Ana.Perez ',
    password: ' secret-1 ',
    role: 'EMPLOYEE',
  };

  describe('access', () => {
    it('answers 401 without a session', async () => {
      await http().get('/api/users').expect(401);
    });

    it('answers 403 to EMPLOYEE on every route', async () => {
      const cookie = await login('employee');
      await http().get('/api/users').set('Cookie', cookie).expect(403);
      await http().get('/api/users/3').set('Cookie', cookie).expect(403);
      await post(cookie, valid).expect(403);
      await patch(cookie, 3, { firstName: 'X' }).expect(403);
    });

    it('has no delete route', async () => {
      const cookie = await login('lacuna');
      await http().delete('/api/users/3').set('Cookie', cookie).expect(404);
    });

    it('rejects a cross-site PATCH', async () => {
      const cookie = await login('lacuna');
      await patch(cookie, 3, { firstName: 'X' })
        .set('Sec-Fetch-Site', 'cross-site')
        .expect(403);
    });
  });

  describe('list and detail', () => {
    it('applies defaults and trims the search', async () => {
      const cookie = await login('admin');
      const response = await http()
        .get('/api/users')
        .query({ search: '  ana  ' })
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body).toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      });
      expect(response.get('Cache-Control')).toBe('no-store');
    });

    it.each([
      { page: 0 },
      { page: 'x' },
      { page: 1.5 },
      { page: 1e12 },
      { pageSize: 101 },
      { search: ['a', 'b'] },
      { role: 'OWNER' },
      { role: '' },
      { role: ['ADMIN', 'EMPLOYEE'] },
      { unknown: 1 },
    ])('rejects the query %j', async (query) => {
      const cookie = await login('admin');
      await http().get('/api/users').query(query).set('Cookie', cookie).expect(400);
    });

    it('returns a user without the password hash', async () => {
      const cookie = await login('admin');
      const response = await http()
        .get('/api/users/1')
        .set('Cookie', cookie)
        .expect(200);
      expect(response.body).toEqual({
        id: 1,
        firstName: null,
        lastName: null,
        dni: null,
        username: 'lacuna',
        role: 'MASTER',
        isActive: true,
        createdAt: '1970-01-01T00:00:00.000Z',
        updatedAt: '1970-01-01T00:00:00.000Z',
        creator: null,
        updater: null,
      });
    });

    it.each([
      ['99', 404],
      ['99999999999', 404],
      ['abc', 400],
    ])('answers GET /users/%s with %d', async (id, status) => {
      const cookie = await login('admin');
      await http().get(`/api/users/${id}`).set('Cookie', cookie).expect(status);
    });
  });

  describe('create', () => {
    it('normalizes the input and lets the new user sign in', async () => {
      const cookie = await login('admin');
      const response = await post(cookie, valid).expect(201);
      expect(response.body).toMatchObject({
        firstName: 'Ana',
        lastName: 'Pérez',
        dni: '30123456',
        username: 'ana.perez',
        role: 'EMPLOYEE',
        isActive: true,
        creator: { id: 2, username: 'admin' },
        updater: null,
      });
      expect(response.body).not.toHaveProperty('passwordHash');
      // The password is stored exactly as sent.
      await login('ana.perez', ' secret-1 ');
    });

    it.each([
      { firstName: '   ' },
      { firstName: 'a'.repeat(101) },
      { lastName: undefined },
      { dni: '123456' },
      { dni: '123456789' },
      { dni: '1234567a' },
      { dni: 30123456 },
      { username: 'ána' },
      { username: '' },
      { password: 'short12' },
      { password: 'a'.repeat(129) },
      { password: 12345678 },
      { role: 'OWNER' },
      { role: undefined },
      { isActive: 'true' },
      { isActive: null },
      { creatorUserId: 1 },
      { updaterUserId: 1 },
      { id: 9 },
    ])('rejects %j', async (changes) => {
      const cookie = await login('lacuna');
      await post(cookie, { ...valid, ...changes }).expect(400);
      expect(rows).toHaveLength(3);
    });

    it.each(['dni', 'username'])('reports a duplicate %s', async (field) => {
      const cookie = await login('lacuna');
      await post(cookie, valid).expect(201);
      const other = { ...valid, dni: '40123456', username: 'other' };
      const response = await post(cookie, {
        ...other,
        [field]: valid[field as 'dni' | 'username'],
      }).expect(409);
      expect(response.body).toMatchObject({ statusCode: 409, field });
    });

    it('forbids ADMIN to create ADMIN, and MASTER to create MASTER', async () => {
      await post(await login('admin'), { ...valid, role: 'ADMIN' }).expect(403);
      await post(await login('lacuna'), { ...valid, role: 'MASTER' }).expect(403);
    });
  });

  describe('update', () => {
    it('records the updater', async () => {
      const response = await patch(await login('admin'), 3, {
        firstName: ' Juan ',
      }).expect(200);
      expect(response.body).toMatchObject({
        firstName: 'Juan',
        lastName: null,
        isActive: true,
        creator: null,
        updater: { id: 2, username: 'admin' },
      });
    });

    it.each([
      'firstName',
      'lastName',
      'dni',
      'username',
      'password',
      'role',
      'isActive',
    ])('rejects null for %s', async (field) => {
      const before = { ...rows[2] };
      await patch(await login('lacuna'), 3, { [field]: null }).expect(400);
      expect(rows[2]).toEqual(before);
    });

    it.each([{ password: '' }, { firstName: ' ' }, { updaterUserId: 1 }])(
      'rejects %j',
      async (body) => {
        await patch(await login('lacuna'), 3, body).expect(400);
      },
    );

    it('forbids ADMIN to edit MASTER and other users to demote themselves', async () => {
      await patch(await login('admin'), 1, { firstName: 'X' }).expect(403);
      await patch(await login('lacuna'), 1, { role: 'EMPLOYEE' }).expect(403);
      await patch(await login('lacuna'), 1, { isActive: false }).expect(403);
    });

    it('deactivation and password reset end the sessions of the user', async () => {
      const master = await login('lacuna');
      const admin = await login('admin');
      const employee = await login('employee');

      const reset = await patch(master, 2, { password: 'new-password' });
      expect(reset.status).toBe(200);
      // The session of the actor is not replaced by one of the target.
      expect(reset.get('Set-Cookie')).toBeUndefined();
      await me(admin).expect(401);
      await me(await login('admin', 'new-password')).expect(200);

      await patch(master, 3, { isActive: false }).expect(200);
      await me(employee).expect(401);
      await me(master).expect(200);
    });

    it('applies a role change to the open session', async () => {
      const admin = await login('admin');
      await patch(await login('lacuna'), 2, { role: 'EMPLOYEE' }).expect(200);
      await http().get('/api/users').set('Cookie', admin).expect(403);
    });

    it('re-issues the cookie after changing the own password', async () => {
      const oldCookie = await login('lacuna');
      const response = await patch(oldCookie, 1, {
        password: 'new-password',
      }).expect(200);
      expect((response.get('Set-Cookie') ?? []).join()).toContain('HttpOnly');
      await me(oldCookie).expect(401);
      await me(cookieOf(response)).expect(200);
    });
  });
});
