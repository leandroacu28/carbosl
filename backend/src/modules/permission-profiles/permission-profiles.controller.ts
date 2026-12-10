import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Roles } from '../../common/decorators';
import type { Page } from '../../common/page-query.dto';
import {
  CreatePermissionProfileDto,
  ListPermissionProfilesDto,
  UpdatePermissionProfileDto,
} from './dto/permission-profile.dto';
import {
  type PermissionProfileDetailView,
  PermissionProfilesService,
  type PermissionProfileView,
} from './permission-profiles.service';

/**
 * Only MASTER and ADMIN manage profiles. Employees never do, whatever their
 * own profile grants, so this is not a section.
 */
@ApiTags('permission-profiles')
@Roles(Role.ADMIN)
@Controller('permission-profiles')
export class PermissionProfilesController {
  constructor(private readonly profiles: PermissionProfilesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Query() query: ListPermissionProfilesDto,
  ): Promise<Page<PermissionProfileView>> {
    return this.profiles.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<PermissionProfileDetailView> {
    return this.profiles.get(id);
  }

  @Post()
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreatePermissionProfileDto,
  ): Promise<PermissionProfileView> {
    return this.profiles.create(actor, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePermissionProfileDto,
  ): Promise<PermissionProfileDetailView> {
    return this.profiles.update(actor, id, dto);
  }
}
