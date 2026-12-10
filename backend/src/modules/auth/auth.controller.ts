import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Public } from '../../common/decorators';
import type { PermissionMap } from '../../common/permissions';
import { PermissionsService } from '../permission-profiles/permissions.service';
import { SessionService } from '../session/session.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

export interface SessionUser extends AuthUser {
  permissions: PermissionMap;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly permissions: PermissionsService,
  ) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthUser> {
    const { token, user } = await this.auth.login(dto.username, dto.password);
    this.sessions.setCookie(response, token);
    return user;
  }

  // Public so that an expired or revoked session can still be cleared.
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) response: Response): void {
    this.sessions.clearCookie(response);
  }

  /**
   * The signed-in user and its effective level in every section: the fixed
   * levels of MASTER and ADMIN, or the active profile of an EMPLOYEE.
   */
  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@CurrentUser() user: AuthUser): Promise<SessionUser> {
    return { ...user, permissions: await this.permissions.effective(user) };
  }
}
