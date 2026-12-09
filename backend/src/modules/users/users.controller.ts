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
import { Role } from '@prisma/client';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Roles } from '../../common/decorators';
import { SessionService } from '../session/session.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  type UserDetail,
  type UserPage,
  UsersService,
  type UserView,
} from './users.service';

@ApiTags('users')
@Roles(Role.MASTER, Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListUsersDto): Promise<UserPage> {
    return this.users.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<UserDetail> {
    return this.users.get(id);
  }

  @Post()
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateUserDto,
  ): Promise<UserView> {
    return this.users.create(actor, dto);
  }

  @Patch(':id')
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
