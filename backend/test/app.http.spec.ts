import { Controller, Get, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { APP_OPTIONS, setupApp } from '../src/app.setup';
import type { AuthUser } from '../src/common/auth-user';
import { Roles } from '../src/common/decorators';
import { parseEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';

/** Probe routes, independent of any product route. */
@Controller('probe')
class ProbeController {
  @Roles(Role.ADMIN)
  @Get('admin')
  admin(): { ok: true } {
    return { ok: true };
  }

  @Get('crash')
  crash(): never {
    throw new Error('secret internal detail');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

const PASSWORD = 'correct-password';

describe('HTTP API', () => {
  let app: NestExpressApplication;
  let passwordHash: string;
  let role: Role;
  let isActive: boolean;
  let initialized: boolean;

  const prisma = {
    user: { findUnique: jest.fn(), create: jest.fn() },
    systemSetting: { findUnique: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  };

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  // A fresh application per test also resets the in-memory throttler.
  beforeEach(async () => {
    jest.resetAllMocks();
    role = Role.MASTER;
    isActive = true;
    initialized = false;

    prisma.user.findUnique.mockImplementation(
      ({ where }: { where: { id?: number; username?: string } }) =>
        Promise.resolve(
          where.id === 1 || where.username === 'lacuna'
            ? { id: 1, username: 'lacuna', passwordHash, role, isActive }
            : null,
        ),
    );
    prisma.systemSetting.findUnique.mockImplementation(() =>
      Promise.resolve(initialized ? { key: 'system.initialized' } : null),
    );
    prisma.$transaction.mockImplementation(() => {
      initialized = true;
      return Promise.resolve([]);
    });
    prisma.$queryRaw.mockResolvedValue([{ 1: 1 }]);

    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'mysql://u:p@localhost:3310/db',
      JWT_SECRET: 'x'.repeat(32),
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register(env), ProbeModule],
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
  const login = (body: object = { username: 'Lacuna', password: PASSWORD }) =>
    http().post('/api/auth/login').send(body);
  const cookieOf = (response: request.Response): string =>
    (response.get('Set-Cookie') ?? []).join(';').split(';')[0] ?? '';

  describe('session', () => {
    it('supports login -> me -> logout with the cookie', async () => {
      const loggedIn = await login().expect(200);
      expect(loggedIn.body).toEqual({
        id: 1,
        username: 'lacuna',
        role: 'MASTER',
      });
      const setCookie = (loggedIn.get('Set-Cookie') ?? []).join(',');
      expect(setCookie).toMatch(/^erp_token=/);
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).toContain('Max-Age=28800');
      expect(setCookie).not.toContain('Secure');

      const me = await http()
        .get('/api/auth/me')
        .set('Cookie', cookieOf(loggedIn))
        .expect(200);
      expect((me.body as AuthUser).username).toBe('lacuna');

      const loggedOut = await http().post('/api/auth/logout').expect(204);
      expect((loggedOut.get('Set-Cookie') ?? []).join(',')).toMatch(
        /^erp_token=;.*Expires=Thu, 01 Jan 1970/,
      );
    });

    it('accepts the token as a Bearer header', async () => {
      const token = cookieOf(await login()).split('=')[1];
      await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('answers 401 without a session', async () => {
      const response = await http().get('/api/auth/me').expect(401);
      expect(response.body).toEqual({
        statusCode: 401,
        message: 'La sesión no es válida o ha expirado.',
      });
    });

    it('revokes access as soon as the user is deactivated', async () => {
      const cookie = cookieOf(await login());
      isActive = false;
      await http().get('/api/auth/me').set('Cookie', cookie).expect(401);
    });

    it('gives the same 401 body for a wrong password and an unknown user', async () => {
      const wrong = await login({ username: 'lacuna', password: 'x' });
      const unknown = await login({ username: 'ghost', password: 'x' });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(unknown.body).toEqual(wrong.body);
      expect(wrong.get('Set-Cookie')).toBeUndefined();
    });
  });

  describe('validation', () => {
    it('rejects missing fields with Spanish details', async () => {
      const response = await login({ username: 'lacuna' }).expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        message: 'Los datos enviados no son válidos.',
      });
      expect((response.body as { details: string[] }).details).toContain(
        'La contraseña es obligatoria.',
      );
    });

    it('rejects unknown fields', async () => {
      await login({
        username: 'lacuna',
        password: PASSWORD,
        role: 'MASTER',
      }).expect(400);
    });

    it('hides parser details for malformed JSON', async () => {
      const response = await http()
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"username":')
        .expect(400);
      expect((response.body as { message: string }).message).toBe(
        'La solicitud no es válida.',
      );
    });

    it('answers oversized bodies with 413', async () => {
      await login({ username: 'a'.repeat(200_000), password: 'x' }).expect(413);
    });
  });

  describe('cross-site protection', () => {
    it('rejects an urlencoded login with 415', async () => {
      await http()
        .post('/api/auth/login')
        .type('form')
        .send({ username: 'lacuna', password: PASSWORD })
        .expect(415);
    });

    it.each(['text/plain', 'multipart/form-data; boundary=x'])(
      'rejects a %s login with 415',
      async (type) => {
        const response = await http()
          .post('/api/auth/login')
          .set('Content-Type', type)
          .send(JSON.stringify({ username: 'lacuna', password: PASSWORD }))
          .expect(415);
        expect((response.body as { message: string }).message).toContain('JSON');
      },
    );

    it('accepts JSON with a charset', async () => {
      await login().set('Content-Type', 'application/json; charset=utf-8').expect(200);
    });

    it.each(['/api/auth/login', '/api/auth/logout', '/api/setup/init'])(
      'rejects a cross-site POST %s with 403',
      async (path) => {
        await http().post(path).set('Sec-Fetch-Site', 'cross-site').expect(403);
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['/api/auth/logout', 204],
      ['/api/setup/init', 201],
    ])('accepts our own bodyless POST %s', async (path, status) => {
      await http()
        .post(path)
        .set('Sec-Fetch-Site', 'same-origin')
        .set('Origin', 'http://localhost:3000')
        .set('Content-Length', '0')
        .expect(status);
    });
  });

  describe('authorization', () => {
    it('answers 403 to a role that is not allowed', async () => {
      role = Role.EMPLOYEE;
      const cookie = cookieOf(await login());
      await http().get('/api/probe/admin').set('Cookie', cookie).expect(403);
    });

    it.each([Role.ADMIN, Role.MASTER])('allows %s', async (allowed) => {
      role = allowed;
      const cookie = cookieOf(await login());
      await http().get('/api/probe/admin').set('Cookie', cookie).expect(200);
    });
  });

  describe('throttling', () => {
    it('limits login attempts per IP', async () => {
      for (let i = 0; i < 5; i++) {
        await login({ username: `user${i}`, password: 'x' }).expect(401);
      }
      await login({ username: 'user6', password: 'x' }).expect(429);
    });

    it('limits attempts per account when the forwarded IP rotates', async () => {
      const attempt = (i: number) =>
        login({ username: 'lacuna', password: 'x' }).set(
          'X-Forwarded-For',
          `203.0.113.${i}`,
        );
      for (let i = 0; i < 5; i++) {
        await attempt(i).expect(401);
      }
      const blocked = await attempt(99).expect(429);
      expect((blocked.body as { message: string }).message).toContain(
        'Demasiados intentos',
      );
    });
  });

  describe('username variants', () => {
    it.each(['lacuná', 'ｌａｃｕｎａ', 'LACUNÁ', 'laćuna', 'lacuna\u200b', 'la cuna'])(
      'rejects %j before the database',
      async (username) => {
        await login({ username, password: 'x' }).expect(400);
        expect(prisma.user.findUnique).not.toHaveBeenCalled();
      },
    );

    it('cannot extend or consume the account limit, even rotating the IP', async () => {
      const variants = ['lacuná', 'ｌａｃｕｎａ', 'Lacuñá', 'lácuna'];
      const attempt = (i: number, username: string) =>
        login({ username, password: 'x' }).set(
          'X-Forwarded-For',
          `203.0.113.${i}`,
        );
      for (let i = 0; i < 8; i++) {
        await attempt(i, variants[i % variants.length] ?? '').expect(400);
      }
      // Equivalent spellings share one bucket, untouched by the variants.
      const spellings = ['lacuna', 'LACUNA', ' Lacuna ', 'lacunA', 'LaCuNa'];
      for (const [i, username] of spellings.entries()) {
        await attempt(100 + i, username).expect(401);
      }
      await attempt(200, 'lacuna').expect(429);
      await attempt(201, 'lacuná').expect(400);
    });

    it('does not count successful logins toward the account limit', async () => {
      for (let i = 0; i < 8; i++) {
        await login().set('X-Forwarded-For', `203.0.113.${i}`).expect(200);
      }
    });
  });

  describe('setup', () => {
    it('initializes once and then reports a conflict', async () => {
      const before = await http().get('/api/setup/status').expect(200);
      expect(before.body).toEqual({
        initialized: false,
        masterUsername: 'lacuna',
      });
      const created = await http().post('/api/setup/init').expect(201);
      expect(JSON.stringify(created.body)).not.toContain('demo');
      await http().post('/api/setup/init').expect(409);
      const after = await http().get('/api/setup/status').expect(200);
      expect(after.body).toEqual({ initialized: true, masterUsername: null });
    });
  });

  describe('errors', () => {
    it('reports health', async () => {
      await http().get('/api/health').expect(200, { status: 'ok' });
      prisma.$queryRaw.mockRejectedValue(new Error('down'));
      await http().get('/api/health').expect(503);
    });

    it('maps an unreachable database to 503', async () => {
      prisma.user.findUnique.mockRejectedValue(
        new Prisma.PrismaClientInitializationError(
          "Can't reach database server at localhost:3310",
          'test',
        ),
      );
      const response = await login().expect(503);
      expect(JSON.stringify(response.body)).not.toContain('3310');
    });

    it('hides internal error details', async () => {
      const cookie = cookieOf(await login());
      const response = await http()
        .get('/api/probe/crash')
        .set('Cookie', cookie)
        .expect(500);
      expect(JSON.stringify(response.body)).not.toContain('secret');
    });

    it('answers unknown routes with a Spanish 404', async () => {
      const response = await http().get('/api/nope').expect(404);
      expect((response.body as { message: string }).message).toBe(
        'El recurso solicitado no existe.',
      );
    });
  });
});
