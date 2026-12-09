import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import type { CookieOptions, Response } from 'express';
import {
  AUTH_COOKIE,
  type JwtPayload,
  passwordFingerprint,
} from '../../common/auth-token';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';

@Injectable()
export class SessionService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  issueToken(user: Pick<User, 'id' | 'passwordHash'>): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      pwd: passwordFingerprint(user.passwordHash),
    };
    return this.jwt.signAsync(payload);
  }

  setCookie(response: Response, token: string): void {
    response.cookie(AUTH_COOKIE, token, {
      ...this.cookieOptions(),
      maxAge: this.env.JWT_EXPIRES_IN_SECONDS * 1000,
    });
  }

  clearCookie(response: Response): void {
    response.clearCookie(AUTH_COOKIE, this.cookieOptions());
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.env.NODE_ENV === 'production',
      path: '/',
    };
  }
}
