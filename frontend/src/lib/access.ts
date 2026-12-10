import type {
  PermissionLevel,
  PermissionSection,
  Role,
  SessionUser,
} from "@/lib/api/types";

/** What a check needs to know about the signed-in user. */
export type Access = Pick<SessionUser, "role" | "permissions">;

/** Level that a screen or action requires. NONE would let everybody in. */
export type RequiredLevel = Exclude<PermissionLevel, "NONE">;

const RANK: Record<PermissionLevel, number> = { NONE: 0, READ: 1, FULL: 2 };

/** MASTER and ADMIN follow fixed role rules, not permission profiles. */
export function isAdministrator(role: Role): boolean {
  return role === "MASTER" || role === "ADMIN";
}

/**
 * Mirrors the API guard: READ opens a section, FULL also changes it (FULL
 * includes READ). The API already answers FULL everywhere for MASTER and
 * ADMIN; the role check keeps them unrestricted even if it did not. A missing
 * map or section grants nothing, so a malformed session fails closed.
 */
export function can(
  user: Access,
  section: PermissionSection,
  level: RequiredLevel,
): boolean {
  if (isAdministrator(user.role)) return true;
  return RANK[user.permissions?.[section] ?? "NONE"] >= RANK[level];
}

/** Whether every one of the lists a screen loads can be read. */
export function canReadAll(
  user: Access,
  sections: readonly PermissionSection[],
): boolean {
  return sections.every((section) => can(user, section, "READ"));
}
