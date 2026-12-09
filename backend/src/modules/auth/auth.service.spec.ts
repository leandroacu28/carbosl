import { HttpException, UnauthorizedException } from '@nestjs/common';
import type { SessionService } from '../session/session.service';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { LoginAttemptsService } from './login-attempts.service';
import type { PasswordService } from './password.service';

const storedUser = {
  id: 7,
  username: 'lacuna',
  passwordHash: 'stored-hash',
  role: 'MASTER',
  isActive: true,
};

function setup() {
  const users = { findByUsername: jest.fn().mockResolvedValue(storedUser) };
  const passwords = {
    verify: jest.fn().mockResolvedValue(true),
    verifyDummy: jest.fn().mockResolvedValue(undefined),
  };
  const sessions = { issueToken: jest.fn().mockResolvedValue('signed-token') };
  const service = new AuthService(
    users as unknown as UsersService,
    passwords as unknown as PasswordService,
    sessions as unknown as SessionService,
    new LoginAttemptsService(),
  );
  return { service, users, passwords, sessions };
}

describe('AuthService.login', () => {
  it('returns a token and the public user fields', async () => {
    const { service, sessions } = setup();

    await expect(service.login('lacuna', 'demo')).resolves.toEqual({
      token: 'signed-token',
      user: { id: 7, username: 'lacuna', role: 'MASTER' },
    });
    expect(sessions.issueToken).toHaveBeenCalledWith(storedUser);
  });

  it('rejects a wrong password', async () => {
    const { service, passwords, sessions } = setup();
    passwords.verify.mockResolvedValue(false);

    await expect(service.login('lacuna', 'bad')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(sessions.issueToken).not.toHaveBeenCalled();
  });

  it('spends a dummy verification on an unknown user', async () => {
    const { service, users, passwords } = setup();
    users.findByUsername.mockResolvedValue(null);

    await expect(service.login('ghost', 'demo')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(passwords.verifyDummy).toHaveBeenCalledWith('demo');
  });

  it('counts failures but neither successes nor outages', async () => {
    const { service, users, passwords } = setup();
    for (let i = 0; i < 8; i++) await service.login('lacuna', 'demo');

    users.findByUsername.mockRejectedValue(new Error('database down'));
    for (let i = 0; i < 8; i++) {
      await expect(service.login('lacuna', 'demo')).rejects.toThrow(
        'database down',
      );
    }

    users.findByUsername.mockResolvedValue(storedUser);
    passwords.verify.mockResolvedValue(false);
    // Sent in parallel: the limit must hold before any verification ends.
    const statuses = await Promise.all(
      Array.from({ length: 10 }, () =>
        service.login('lacuna', 'bad').then(
          () => 200,
          (error: HttpException) => error.getStatus(),
        ),
      ),
    );
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(5);
  });

  it('rejects an inactive user with the same message as a wrong password', async () => {
    const { service, users, passwords } = setup();
    users.findByUsername.mockResolvedValue({ ...storedUser, isActive: false });
    const inactive = await service.login('lacuna', 'demo').catch((e: Error) => e);

    users.findByUsername.mockResolvedValue(storedUser);
    passwords.verify.mockResolvedValue(false);
    const wrong = await service.login('lacuna', 'bad').catch((e: Error) => e);

    expect(inactive).toBeInstanceOf(UnauthorizedException);
    expect((inactive as Error).message).toBe((wrong as Error).message);
  });
});
