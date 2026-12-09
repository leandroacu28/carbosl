import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { UsersService } from '../../modules/users/users.service';
import {
  AUTH_COOKIE,
  type JwtPayload,
  passwordFingerprint,
} from '../auth-token';
import type { AuthenticatedRequest } from '../auth-user';
import { IS_PUBLIC_KEY } from '../decorators';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const payload = await this.verifyToken(this.extractToken(request));

    // Outside the try/catch of verifyToken on purpose: a database failure
    // must surface as a server error, never as an expired session.
    const user = await this.users.findById(payload.sub);
    if (
      !user?.isActive ||
      payload.pwd !== passwordFingerprint(user.passwordHash)
    ) {
      throw this.unauthorized();
    }

    request.user = { id: user.id, username: user.username, role: user.role };
    return true;
  }

  private async verifyToken(token: string | undefined): Promise<JwtPayload> {
    if (!token) {
      throw this.unauthorized();
    }
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw this.unauthorized();
    }
    if (!Number.isInteger(payload.sub) || typeof payload.pwd !== 'string') {
      throw this.unauthorized();
    }
    return payload;
  }

  private extractToken(request: Request): string | undefined {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const cookie = cookies?.[AUTH_COOKIE];
    if (typeof cookie === 'string' && cookie) {
      return cookie;
    }
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    return scheme?.toLowerCase() === 'bearer' ? token : undefined;
  }

  private unauthorized(): UnauthorizedException {
    return new UnauthorizedException('La sesión no es válida o ha expirado.');
  }
}
