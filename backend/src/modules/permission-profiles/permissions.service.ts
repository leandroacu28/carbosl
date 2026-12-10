import { Injectable } from '@nestjs/common';
import { PermissionLevel, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import {
  grants,
  type PermissionMap,
  type SectionRequirement,
  toPermissionMap,
  uniformPermissions,
} from '../../common/permissions';
import { PrismaService } from '../../prisma/prisma.service';

/** Fixed levels of the roles that do not use a profile. */
const ROLE_LEVELS: Partial<Record<Role, PermissionLevel>> = {
  [Role.MASTER]: PermissionLevel.FULL,
  [Role.ADMIN]: PermissionLevel.FULL,
};

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Levels of the user in every section. Read from the database on every
   * call, never from the token, so profile edits apply at once. An EMPLOYEE
   * without an active profile has no access anywhere.
   */
  async effective(user: AuthUser): Promise<PermissionMap> {
    const roleLevel = ROLE_LEVELS[user.role];
    if (roleLevel) {
      return uniformPermissions(roleLevel);
    }
    const row = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        permissionProfile: {
          select: {
            isActive: true,
            permissions: { select: { section: true, level: true } },
          },
        },
      },
    });
    const profile = row?.permissionProfile;
    return profile?.isActive
      ? toPermissionMap(profile.permissions)
      : uniformPermissions(PermissionLevel.NONE);
  }

  async allows(
    user: AuthUser,
    { section, level }: SectionRequirement,
  ): Promise<boolean> {
    if (ROLE_LEVELS[user.role]) {
      return true;
    }
    const permissions = await this.effective(user);
    return grants(permissions[section], level);
  }
}
