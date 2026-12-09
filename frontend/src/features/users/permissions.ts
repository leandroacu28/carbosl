import type { ManagedUser, Role, User } from "@/lib/api/types";

/** Mirrors the API rules, which are the ones that are enforced. */
const MANAGEABLE_ROLES: Record<Role, readonly Role[]> = {
  MASTER: ["ADMIN", "EMPLOYEE"],
  ADMIN: ["EMPLOYEE"],
  EMPLOYEE: [],
};

/** Roles the actor may create, edit and assign. */
export function assignableRoles(role: Role): readonly Role[] {
  return MANAGEABLE_ROLES[role];
}

export function canManageUsers(role: Role): boolean {
  return MANAGEABLE_ROLES[role].length > 0;
}

/** Users may edit their own data, except username, role and status. */
export function isSelf(actor: User, target: Pick<ManagedUser, "id">): boolean {
  return actor.id === target.id;
}

export function canEditUser(
  actor: User,
  target: Pick<ManagedUser, "id" | "role">,
): boolean {
  return (
    canManageUsers(actor.role) &&
    (isSelf(actor, target) || assignableRoles(actor.role).includes(target.role))
  );
}

/**
 * Deactivating or reactivating another user follows the role hierarchy. The
 * own status is locked, so nobody can lock themselves out.
 */
export function canToggleUserStatus(
  actor: User,
  target: Pick<ManagedUser, "id" | "role">,
): boolean {
  return (
    !isSelf(actor, target) && assignableRoles(actor.role).includes(target.role)
  );
}
