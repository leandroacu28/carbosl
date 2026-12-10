import { Module } from '@nestjs/common';
import { PermissionProfilesModule } from '../permission-profiles/permission-profiles.module';
import { SessionModule } from '../session/session.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [SessionModule, PermissionProfilesModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
