import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { PermissionSection, Role } from '@prisma/client';
import type { AuthenticatedRequest, AuthUser } from './auth-user';
import type { RequiredLevel, SectionRequirement } from './permissions';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';
export const SECTION_KEY = 'section';

/** Skips JWT authentication for the route. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restricts the route to the given roles. MASTER is always allowed. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Requires a level in a section. MASTER and ADMIN always pass; EMPLOYEE
 * users pass when their active permission profile grants the level. READ
 * marks the routes that only read; FULL, the ones that write.
 */
export const RequireSection = (
  section: PermissionSection,
  level: RequiredLevel,
) => SetMetadata(SECTION_KEY, { section, level } satisfies SectionRequirement);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser | undefined =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
