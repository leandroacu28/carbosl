import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { PermissionsService } from '../../modules/permission-profiles/permissions.service';
import type { AuthenticatedRequest } from '../auth-user';
import { ROLES_KEY, SECTION_KEY } from '../decorators';
import type { SectionRequirement } from '../permissions';

/**
 * Authorization by role (@Roles) and by section (@RequireSection). A route
 * with both must satisfy both. MASTER is always allowed.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      targets,
    );
    const section = this.reflector.getAllAndOverride<
      SectionRequirement | undefined
    >(SECTION_KEY, targets);
    if (!roles && !section) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) {
      throw forbidden();
    }
    if (user.role === Role.MASTER) {
      return true;
    }
    if (roles && !roles.includes(user.role)) {
      throw forbidden();
    }
    if (section && !(await this.permissions.allows(user, section))) {
      throw forbidden();
    }
    return true;
  }
}

function forbidden(): ForbiddenException {
  return new ForbiddenException('No tiene permisos para realizar esta acción.');
}
