import { Module } from '@nestjs/common';
import { PermissionProfilesModule } from '../permission-profiles/permission-profiles.module';
import { SessionModule } from '../session/session.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginAttemptsService } from './login-attempts.service';

@Module({
  imports: [UsersModule, SessionModule, PermissionProfilesModule],
  controllers: [AuthController],
  providers: [AuthService, LoginAttemptsService],
  exports: [SessionModule],
})
export class AuthModule {}
