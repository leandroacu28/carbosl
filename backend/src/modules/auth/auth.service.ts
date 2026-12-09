import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthUser } from '../../common/auth-user';
import { SessionService } from '../session/session.service';
import { UsersService } from '../users/users.service';
import { LoginAttemptsService } from './login-attempts.service';
import { PasswordService } from './password.service';

export interface LoginResult {
  token: string;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly attempts: LoginAttemptsService,
  ) {}

  /** Expects a normalized username that matches USERNAME_PATTERN. */
  async login(username: string, password: string): Promise<LoginResult> {
    const attempt = this.attempts.begin(username);
    try {
      const result = await this.authenticate(username, password);
      attempt.reset();
      return result;
    } catch (error) {
      // Only rejected credentials count; an outage must not lock the account.
      if (!(error instanceof UnauthorizedException)) {
        attempt.release();
      }
      throw error;
    }
  }

  private async authenticate(
    username: string,
    password: string,
  ): Promise<LoginResult> {
    const user = await this.users.findByUsername(username);
    if (!user) {
      await this.passwords.verifyDummy(password);
      throw this.invalidCredentials();
    }

    const matches = await this.passwords.verify(user.passwordHash, password);
    if (!matches || !user.isActive) {
      throw this.invalidCredentials();
    }

    return {
      token: await this.sessions.issueToken(user),
      user: { id: user.id, username: user.username, role: user.role },
    };
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException('Usuario o contraseña incorrectos.');
  }
}
