import { type Access, can } from "@/lib/access";
import type { ManagedUser, Role, User } from "@/lib/api/types";

/** Who acts on the users screen: the signed-in user with its levels. */
export type UserActor = Pick<User, "id"> & Access;

/**
 * Mirrors the API rules, which are the ones that are enforced. An EMPLOYEE
 * only manages users with FULL in Usuarios, and then only other employees.
 */
const MANAGEABLE_ROLES: Record<Role, readonly Role[]> = {
  MASTER: ["ADMIN", "EMPLOYEE"],
  ADMIN: ["EMPLOYEE"],
  EMPLOYEE: ["EMPLOYEE"],
};

/** Roles the actor may create, edit and assign; none without USERS FULL. */
export function assignableRoles(actor: Access): readonly Role[] {
  return can(actor, "USERS", "FULL") ? MANAGEABLE_ROLES[actor.role] : [];
}

export function canManageUsers(actor: Access): boolean {
  return assignableRoles(actor).length > 0;
}

/** Users may edit their own data, except username, role, status and profile. */
export function isSelf(
  actor: Pick<User, "id">,
  target: Pick<ManagedUser, "id">,
): boolean {
  return actor.id === target.id;
}

/**
 * An EMPLOYEE may also not edit an employee whose profile grants more than its
 * own. The list does not carry the levels of each profile, so that rule is
 * left to the API, which answers 403.
 */
export function canEditUser(
  actor: UserActor,
  target: Pick<ManagedUser, "id" | "role">,
): boolean {
  return (
    canManageUsers(actor) &&
    (isSelf(actor, target) || assignableRoles(actor).includes(target.role))
  );
}

/**
 * Deactivating or reactivating another user follows the role hierarchy. The
 * own status is locked, so nobody can lock themselves out.
 */
export function canToggleUserStatus(
  actor: UserActor,
  target: Pick<ManagedUser, "id" | "role">,
): boolean {
  return !isSelf(actor, target) && assignableRoles(actor).includes(target.role);
}
