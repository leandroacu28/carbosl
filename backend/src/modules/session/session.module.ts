import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { PasswordService } from '../auth/password.service';
import { SessionService } from './session.service';

/** Tokens, cookies and password hashing, shared by auth and users. */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: {
          algorithm: 'HS256' as const,
          expiresIn: env.JWT_EXPIRES_IN_SECONDS,
        },
        verifyOptions: { algorithms: ['HS256' as const] },
      }),
    }),
  ],
  providers: [PasswordService, SessionService],
  exports: [JwtModule, PasswordService, SessionService],
})
export class SessionModule {}
