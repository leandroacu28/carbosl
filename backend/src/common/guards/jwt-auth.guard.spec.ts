import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { UsersService } from '../../modules/users/users.service';
import { passwordFingerprint } from '../auth-token';
import { JwtAuthGuard } from './jwt-auth.guard';

interface FakeRequest {
  cookies?: Record<string, string>;
  headers: Record<string, string>;
  user?: unknown;
}

const SECRET = 's'.repeat(32);
const jwt = new JwtService({
  secret: SECRET,
  signOptions: { algorithm: 'HS256', expiresIn: 60 },
  verifyOptions: { algorithms: ['HS256'] },
});
const activeUser = {
  id: 7,
  username: 'lacuna',
  passwordHash: 'stored-hash',
  role: 'MASTER',
  isActive: true,
};

const payload = { sub: 7, pwd: passwordFingerprint('stored-hash') };

interface SetupOptions {
  isPublic?: boolean;
  user?: object | null;
}

function setup({ isPublic = false, user = activeUser }: SetupOptions = {}) {
  const users = { findById: jest.fn().mockResolvedValue(user) };
  const guard = new JwtAuthGuard(
    { getAllAndOverride: () => isPublic } as unknown as Reflector,
    jwt,
    users as unknown as UsersService,
  );
  const run = (request: FakeRequest) =>
    guard.canActivate({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext);
  return { run, users };
}

describe('JwtAuthGuard', () => {
  it('lets public routes through without touching the database', async () => {
    const { run, users } = setup({ isPublic: true });
    await expect(run({ headers: {} })).resolves.toBe(true);
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('accepts the cookie and attaches only public user fields', async () => {
    const { run } = setup();
    const request: FakeRequest = {
      headers: {},
      cookies: { erp_token: jwt.sign(payload) },
    };
    await expect(run(request)).resolves.toBe(true);
    expect(request.user).toEqual({ id: 7, username: 'lacuna', role: 'MASTER' });
  });

  it('accepts a Bearer header', async () => {
    const { run } = setup();
    await expect(
      run({ headers: { authorization: `Bearer ${jwt.sign(payload)}` } }),
    ).resolves.toBe(true);
  });

  it.each([
    ['missing token', {}],
    ['garbage token', { erp_token: 'garbage' }],
    ['expired token', { erp_token: jwt.sign(payload, { expiresIn: -1 }) }],
    [
      'wrong algorithm',
      { erp_token: jwt.sign(payload, { algorithm: 'HS512' }) },
    ],
    [
      'wrong secret',
      { erp_token: jwt.sign(payload, { secret: 'o'.repeat(32) }) },
    ],
    ['missing password fingerprint', { erp_token: jwt.sign({ sub: 7 }) }],
    ['non-numeric subject', { erp_token: jwt.sign({ ...payload, sub: 'x' }) }],
  ])('rejects: %s', async (_name, cookies) => {
    const { run, users } = setup();
    await expect(run({ headers: {}, cookies })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(users.findById).not.toHaveBeenCalled();
  });

  it.each([
    ['deleted', null],
    ['inactive', { ...activeUser, isActive: false }],
    ['re-passworded', { ...activeUser, passwordHash: 'newer-hash' }],
  ])('rejects a %s user with a valid token', async (_name, user) => {
    const { run } = setup({ user });
    await expect(
      run({ headers: {}, cookies: { erp_token: jwt.sign(payload) } }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('propagates database failures instead of reporting a 401', async () => {
    const { run, users } = setup();
    const failure = new Error('database down');
    users.findById.mockRejectedValue(failure);
    await expect(
      run({ headers: {}, cookies: { erp_token: jwt.sign(payload) } }),
    ).rejects.toBe(failure);
  });
});
