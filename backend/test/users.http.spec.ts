import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { LEGACY_EMPLOYEE_LEVELS, profileWith } from './permission-fixtures';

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
  permissionProfileId: number | null;
}

interface Profile extends ReturnType<typeof profileWith> {
  id: number;
  name: string;
}

const LEGACY = 10;
const INACTIVE = 11;
const USER_MANAGER = 12;
const SALES = 13;

describe('Users HTTP API', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  let rows: Row[];
  let profiles: Profile[];

  const projectAll = (field: unknown, select: Record<string, unknown>): unknown =>
    Array.isArray(field)
      ? field.map((item: Record<string, unknown>) => project(item, select))
      : project(field as Record<string, unknown>, select);
  /** Only the selected keys, like Prisma; nested selects included. */
  const project = (
    value: Record<string, unknown>,
    select: Record<string, unknown>,
  ): object =>
    Object.fromEntries(
      Object.entries(select).map(([key, nested]) => {
        const field = value[key];
        const inner = (nested as { select?: Record<string, unknown> }).select;
        return [
          key,
          inner && field ? projectAll(field, inner) : field,
        ];
      }),
    );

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
      permissionProfile:
        profiles.find(({ id }) => id === row.permissionProfileId) ?? null,
    };
    return project(full, select);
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
    // Runs the callback on the same mock, like an interactive transaction.
    $transaction: (write: (tx: object) => Promise<unknown>): Promise<unknown> =>
      write(prisma),
    /** The profile row locked with SELECT ... FOR UPDATE. */
    $queryRaw: (_query: TemplateStringsArray, id: number) => {
      const profile = profiles.find((candidate) => candidate.id === id);
      return Promise.resolve(
        profile ? [{ isActive: profile.isActive ? 1 : 0 }] : [],
      );
    },
    permissionProfile: {
      /** Only what assignableProfiles asks: active ones, by name. */
      findMany: ({
        where,
        select,
      }: {
        where: { isActive: boolean };
        select: Record<string, unknown>;
      }) =>
        Promise.resolve(
          profiles
            .filter(({ isActive }) => isActive === where.isActive)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((profile) => project({ ...profile }, select)),
        ),
    },
    profilePermission: {
      findMany: ({ where }: { where: { profileId: number } }) =>
        Promise.resolve(
          profiles.find(({ id }) => id === where.profileId)?.permissions ?? [],
        ),
    },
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
        where: { id: number; role: Role; permissionProfileId?: number | null };
        data: Partial<Row>;
      }) => {
        const row = rows.find(
          ({ id, role, permissionProfileId }) =>
            id === where.id &&
            role === where.role &&
            (where.permissionProfileId === undefined ||
              permissionProfileId === where.permissionProfileId),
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
    permissionProfileId: role === Role.EMPLOYEE ? LEGACY : null,
  });

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(async () => {
    profiles = [
      { id: LEGACY, name: 'Empleado (heredado)', ...profileWith(LEGACY_EMPLOYEE_LEVELS) },
      { id: INACTIVE, name: 'Inactivo', ...profileWith({ USERS: 'FULL' }, false) },
      {
        id: USER_MANAGER,
        name: 'Personal',
        ...profileWith({ ...LEGACY_EMPLOYEE_LEVELS, USERS: 'FULL' }),
      },
      { id: SALES, name: 'Ventas', ...profileWith({ PRODUCTS: 'FULL' }) },
    ];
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
    permissionProfileId: LEGACY,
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
        permissionProfile: null,
      });
    });

    it('names the profile of an employee', async () => {
      const response = await http()
        .get('/api/users/3')
        .set('Cookie', await login('admin'))
        .expect(200);
      expect(response.body).toMatchObject({
        permissionProfile: {
          id: LEGACY,
          name: 'Empleado (heredado)',
          isActive: true,
        },
      });
    });

    it('tells whether the profile is inactive', async () => {
      rows[2]!.permissionProfileId = INACTIVE;
      const response = await http()
        .get('/api/users/3')
        .set('Cookie', await login('admin'))
        .expect(200);
      expect(response.body).toMatchObject({
        permissionProfile: { id: INACTIVE, name: 'Inactivo', isActive: false },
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
        permissionProfile: { id: LEGACY, name: 'Empleado (heredado)' },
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
      { permissionProfileId: 'x' },
      { permissionProfileId: 0 },
      { permissionProfileId: 1.5 },
      { permissionProfileId: undefined },
      { permissionProfileId: null },
      { permissionProfileId: INACTIVE },
      { permissionProfileId: 99 },
      { role: 'ADMIN', permissionProfileId: LEGACY },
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

    it('creates MASTER-managed ADMIN users without a profile', async () => {
      const response = await post(await login('lacuna'), {
        ...valid,
        role: 'ADMIN',
        permissionProfileId: null,
      }).expect(201);
      expect(response.body).toMatchObject({ permissionProfile: null });
    });

    it('explains a missing or unusable profile on the field', async () => {
      const response = await post(await login('admin'), {
        ...valid,
        permissionProfileId: INACTIVE,
      }).expect(400);
      expect(response.body).toMatchObject({ field: 'permissionProfileId' });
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
      'permissionProfileId',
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
      await patch(await login('lacuna'), 2, {
        role: 'EMPLOYEE',
        permissionProfileId: LEGACY,
      }).expect(200);
      await http().get('/api/users').set('Cookie', admin).expect(403);
    });

    it('requires a profile to demote to EMPLOYEE', async () => {
      const master = await login('lacuna');
      await patch(master, 2, { role: 'EMPLOYEE' }).expect(400);
      await patch(master, 2, {
        role: 'EMPLOYEE',
        permissionProfileId: INACTIVE,
      }).expect(400);
      expect(rows[1]).toMatchObject({ role: Role.ADMIN, permissionProfileId: null });
    });

    it('clears the profile when promoting to ADMIN', async () => {
      await patch(await login('lacuna'), 3, { role: 'ADMIN' }).expect(200);
      expect(rows[2]).toMatchObject({ role: Role.ADMIN, permissionProfileId: null });
    });

    it('changes the profile of an employee', async () => {
      const response = await patch(await login('admin'), 3, {
        permissionProfileId: USER_MANAGER,
      }).expect(200);
      expect(response.body).toMatchObject({
        permissionProfile: { id: USER_MANAGER, name: 'Personal' },
      });
      await patch(await login('admin'), 3, {
        permissionProfileId: INACTIVE,
      }).expect(400);
      expect(rows[2]?.permissionProfileId).toBe(USER_MANAGER);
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
  describe('assignable profiles', () => {
    const assignable = (cookie: string) =>
      http().get('/api/users/assignable-profiles').set('Cookie', cookie);

    it.each(['lacuna', 'admin'])(
      'gives %s every active profile, by name',
      async (username) => {
        const response = await assignable(await login(username)).expect(200);
        expect(response.body).toEqual([
          { id: LEGACY, name: 'Empleado (heredado)' },
          { id: USER_MANAGER, name: 'Personal' },
          { id: SALES, name: 'Ventas' },
        ]);
        expect(response.get('Cache-Control')).toBe('no-store');
      },
    );

    it('gives an EMPLOYEE with FULL in USERS only the profiles it dominates', async () => {
      rows.push({
        ...newRow(4, 'clerk', Role.EMPLOYEE),
        permissionProfileId: USER_MANAGER,
      });
      const response = await assignable(await login('clerk')).expect(200);
      expect(response.body).toEqual([
        { id: LEGACY, name: 'Empleado (heredado)' },
        { id: USER_MANAGER, name: 'Personal' },
      ]);
    });

    it('needs FULL in USERS, not READ', async () => {
      profiles[2]!.permissions = [{ section: 'USERS', level: 'READ' }];
      rows.push({
        ...newRow(4, 'clerk', Role.EMPLOYEE),
        permissionProfileId: USER_MANAGER,
      });
      const cookie = await login('clerk');
      await http().get('/api/users').set('Cookie', cookie).expect(200);
      await assignable(cookie).expect(403);
      await assignable(await login('employee')).expect(403);
    });

    it('answers 401 without a session', async () => {
      await http().get('/api/users/assignable-profiles').expect(401);
    });
  });

  describe('EMPLOYEE with FULL in USERS', () => {
    beforeEach(() => {
      rows.push({ ...newRow(4, 'clerk', Role.EMPLOYEE), permissionProfileId: USER_MANAGER });
    });

    it('reads and manages employees', async () => {
      const cookie = await login('clerk');
      await http().get('/api/users').set('Cookie', cookie).expect(200);
      await http().get('/api/users/3').set('Cookie', cookie).expect(200);
      await post(cookie, valid).expect(201);
      await patch(cookie, 3, { firstName: 'Juan', isActive: false }).expect(200);
      expect(rows[2]).toMatchObject({ firstName: 'Juan', isActive: false, updaterUserId: 4 });
    });

    it('never touches MASTER or ADMIN users nor assigns their roles', async () => {
      const cookie = await login('clerk');
      await post(cookie, { ...valid, role: 'ADMIN', permissionProfileId: null }).expect(403);
      await patch(cookie, 1, { firstName: 'X' }).expect(403);
      await patch(cookie, 2, { firstName: 'X' }).expect(403);
      await patch(cookie, 3, { role: 'ADMIN' }).expect(403);
      expect(rows).toHaveLength(4);
      expect(rows[2]?.role).toBe(Role.EMPLOYEE);
    });

    it('cannot change its own account, role, state or profile', async () => {
      const cookie = await login('clerk');
      for (const body of [
        { username: 'other' },
        { isActive: false },
        { permissionProfileId: LEGACY },
      ]) {
        await patch(cookie, 4, body).expect(403);
      }
      await patch(cookie, 4, { firstName: 'Clara' }).expect(200);
    });

    it('only sees EMPLOYEE users', async () => {
      const cookie = await login('clerk');
      await http().get('/api/users').set('Cookie', cookie).expect(200);
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ role: Role.EMPLOYEE }) as object,
        }),
      );
      const filtered = await http()
        .get('/api/users')
        .query({ role: 'ADMIN' })
        .set('Cookie', cookie)
        .expect(200);
      expect(filtered.body).toMatchObject({ items: [], total: 0 });
      await http().get('/api/users/1').set('Cookie', cookie).expect(404);
      await http().get('/api/users/2').set('Cookie', cookie).expect(404);
    });

    describe('against a peer with more permissions', () => {
      beforeEach(() => {
        rows.push({
          ...newRow(5, 'seller', Role.EMPLOYEE),
          permissionProfileId: SALES,
        });
      });

      it('cannot reset its password nor edit it', async () => {
        const cookie = await login('clerk');
        const response = await patch(cookie, 5, {
          password: 'taken-over',
        }).expect(403);
        expect((response.body as { message: string }).message).toContain(
          'más permisos que los suyos',
        );
        expect(response.body).not.toHaveProperty('field');
        await patch(cookie, 5, { isActive: false }).expect(403);
        expect(rows[4]).toMatchObject({ isActive: true, updaterUserId: null });
        await login('seller');
      });

      it('cannot hand out the stronger profile', async () => {
        const cookie = await login('clerk');
        const refused = await post(cookie, {
          ...valid,
          permissionProfileId: SALES,
        }).expect(403);
        expect(refused.body).toMatchObject({
          message:
            'No puede asignar un perfil de permisos con más permisos que los suyos.',
          field: 'permissionProfileId',
        });
        await patch(cookie, 3, { permissionProfileId: SALES }).expect(403);
        expect(rows).toHaveLength(5);
        expect(rows[2]?.permissionProfileId).toBe(LEGACY);
      });

      it('may reset the password of a dominated peer', async () => {
        const cookie = await login('clerk');
        await patch(cookie, 3, { password: 'new-password' }).expect(200);
        await login('employee', 'new-password');
        await patch(cookie, 3, { permissionProfileId: USER_MANAGER }).expect(
          200,
        );
      });

      it('lets ADMIN manage the stronger peer', async () => {
        const cookie = await login('admin');
        await patch(cookie, 5, { password: 'new-password' }).expect(200);
        await patch(cookie, 3, { permissionProfileId: SALES }).expect(200);
      });
    });

    it('loses the access at once when the profile changes', async () => {
      const cookie = await login('clerk');
      profiles[2]!.permissions = [{ section: 'USERS', level: 'READ' }];
      await http().get('/api/users').set('Cookie', cookie).expect(200);
      await patch(cookie, 3, { firstName: 'X' }).expect(403);
      profiles[2]!.isActive = false;
      await http().get('/api/users').set('Cookie', cookie).expect(403);
    });
  });

  describe('session permissions', () => {
    it.each(['lacuna', 'admin'])('gives %s FULL everywhere', async (username) => {
      const response = await me(await login(username)).expect(200);
      expect((response.body as { permissions: object }).permissions).toEqual({
        SELECTOR: 'FULL',
        PRODUCTS: 'FULL',
        SECTORS: 'FULL',
        CATEGORIES: 'FULL',
        ATTRIBUTES: 'FULL',
        TAGS: 'FULL',
        USERS: 'FULL',
      });
    });

    it('gives an employee the levels of its profile', async () => {
      const response = await me(await login('employee')).expect(200);
      expect(response.body).toEqual({
        id: 3,
        username: 'employee',
        role: 'EMPLOYEE',
        permissions: LEGACY_EMPLOYEE_LEVELS,
      });
    });

    it('fills missing sections with NONE and blanks an inactive profile', async () => {
      rows[2]!.permissionProfileId = SALES;
      const cookie = await login('employee');
      const active = await me(cookie).expect(200);
      expect((active.body as { permissions: object }).permissions).toMatchObject({ PRODUCTS: 'FULL', USERS: 'NONE' });
      profiles[3]!.isActive = false;
      const inactive = await me(cookie).expect(200);
      expect(Object.values((inactive.body as { permissions: object }).permissions)).toEqual(
        Array(7).fill('NONE'),
      );
    });
  });
});
