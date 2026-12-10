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
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionSection } from '@prisma/client';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, RequireSection } from '../../common/decorators';
import { SessionService } from '../session/session.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  type AssignableProfile,
  type UserDetail,
  type UserPage,
  UsersService,
  type UserView,
} from './users.service';

/**
 * MASTER and ADMIN pass as before; an EMPLOYEE needs READ in USERS to read
 * and FULL to write, and the service still limits whom each role manages.
 */
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionService,
  ) {}

  @Get()
  @RequireSection(PermissionSection.USERS, 'READ')
  @Header('Cache-Control', 'no-store')
  list(
    @CurrentUser() viewer: AuthUser,
    @Query() query: ListUsersDto,
  ): Promise<UserPage> {
    return this.users.list(viewer, query);
  }

  /**
   * Profiles for the user form. FULL, not READ: only those who create or edit
   * users need them, and an EMPLOYEE with FULL cannot list profiles otherwise.
   * Declared before ':id' so that the path is not read as an id.
   */
  @Get('assignable-profiles')
  @RequireSection(PermissionSection.USERS, 'FULL')
  @Header('Cache-Control', 'no-store')
  assignableProfiles(
    @CurrentUser() actor: AuthUser,
  ): Promise<AssignableProfile[]> {
    return this.users.assignableProfiles(actor);
  }

  @Get(':id')
  @RequireSection(PermissionSection.USERS, 'READ')
  @Header('Cache-Control', 'no-store')
  get(
    @CurrentUser() viewer: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<UserDetail> {
    return this.users.get(viewer, id);
  }

  @Post()
  @RequireSection(PermissionSection.USERS, 'FULL')
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateUserDto,
  ): Promise<UserView> {
    return this.users.create(actor, dto);
  }

  @Patch(':id')
  @RequireSection(PermissionSection.USERS, 'FULL')
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserDetail> {
    const { user, passwordHash } = await this.users.update(actor, id, dto);
    // The new password just invalidated the token used for this request.
    if (passwordHash !== undefined && id === actor.id) {
      this.sessions.setCookie(
        response,
        await this.sessions.issueToken({ id, passwordHash }),
      );
    }
    return user;
  }
}
