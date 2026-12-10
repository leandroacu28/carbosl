import type {
  PermissionLevel,
  PermissionMap,
  Role,
  SessionUser,
} from "@/lib/api/types";

/** Every section at one level. */
export function permissionsAt(level: PermissionLevel): PermissionMap {
  return {
    SELECTOR: level,
    PRODUCTS: level,
    SECTORS: level,
    CATEGORIES: level,
    ATTRIBUTES: level,
    TAGS: level,
    USERS: level,
  };
}

/**
 * What /auth/me answers: MASTER and ADMIN get FULL everywhere; an EMPLOYEE
 * defaults to reading the catalog only, which is what EMPLOYEE could do
 * before permission profiles.
 */
export function sessionUser(
  user: { id: number; username: string; role: Role },
  permissions: Partial<PermissionMap> = {},
): SessionUser {
  const base =
    user.role === "EMPLOYEE"
      ? { ...permissionsAt("READ"), USERS: "NONE" as const }
      : permissionsAt("FULL");
  return { ...user, permissions: { ...base, ...permissions } };
}

export const master = sessionUser({
  id: 1,
  username: "lacuna",
  role: "MASTER",
});
export const admin = sessionUser({ id: 2, username: "admin", role: "ADMIN" });
export const employee = sessionUser({
  id: 3,
  username: "employee",
  role: "EMPLOYEE",
});
