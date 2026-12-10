import { Module } from '@nestjs/common';
import { PermissionProfilesController } from './permission-profiles.controller';
import { PermissionProfilesService } from './permission-profiles.service';
import { PermissionsService } from './permissions.service';

@Module({
  controllers: [PermissionProfilesController],
  providers: [PermissionProfilesService, PermissionsService],
  exports: [PermissionsService],
})
export class PermissionProfilesModule {}
