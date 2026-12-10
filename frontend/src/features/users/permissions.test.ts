import { describe, expect, it } from "vitest";

import type { PermissionLevel, Role } from "@/lib/api/types";
import { sessionUser } from "@/test/session-users";
import {
  assignableRoles,
  canEditUser,
  canManageUsers,
  canToggleUserStatus,
} from "./permissions";

const actor = (role: Role, users?: PermissionLevel) =>
  sessionUser(
    { id: 1, username: "actor", role },
    users ? { USERS: users } : {},
  );

describe("user permissions", () => {
  it("limits who manages users", () => {
    expect(canManageUsers(actor("MASTER"))).toBe(true);
    expect(canManageUsers(actor("ADMIN"))).toBe(true);
    expect(canManageUsers(actor("EMPLOYEE", "NONE"))).toBe(false);
    expect(canManageUsers(actor("EMPLOYEE", "READ"))).toBe(false);
    expect(canManageUsers(actor("EMPLOYEE", "FULL"))).toBe(true);
  });

  it("never offers MASTER as an assignable role", () => {
    expect(assignableRoles(actor("MASTER"))).toEqual(["ADMIN", "EMPLOYEE"]);
    expect(assignableRoles(actor("ADMIN"))).toEqual(["EMPLOYEE"]);
    expect(assignableRoles(actor("EMPLOYEE", "READ"))).toEqual([]);
    expect(assignableRoles(actor("EMPLOYEE", "FULL"))).toEqual(["EMPLOYEE"]);
  });

  it.each<[Role, PermissionLevel | undefined, Role, boolean]>([
    ["MASTER", undefined, "MASTER", false],
    ["MASTER", undefined, "ADMIN", true],
    ["MASTER", undefined, "EMPLOYEE", true],
    ["ADMIN", undefined, "MASTER", false],
    ["ADMIN", undefined, "ADMIN", false],
    ["ADMIN", undefined, "EMPLOYEE", true],
    ["EMPLOYEE", "READ", "EMPLOYEE", false],
    ["EMPLOYEE", "FULL", "EMPLOYEE", true],
    ["EMPLOYEE", "FULL", "ADMIN", false],
  ])(
    "%s (Usuarios %s) editing another %s: %s",
    (role, users, target, expected) => {
      expect(canEditUser(actor(role, users), { id: 2, role: target })).toBe(
        expected,
      );
    },
  );

  it("allows editing the own account only with FULL in Usuarios", () => {
    expect(canEditUser(actor("MASTER"), { id: 1, role: "MASTER" })).toBe(true);
    expect(canEditUser(actor("ADMIN"), { id: 1, role: "ADMIN" })).toBe(true);
    expect(
      canEditUser(actor("EMPLOYEE", "READ"), { id: 1, role: "EMPLOYEE" }),
    ).toBe(false);
    expect(
      canEditUser(actor("EMPLOYEE", "FULL"), { id: 1, role: "EMPLOYEE" }),
    ).toBe(true);
  });

  it.each<[Role, PermissionLevel | undefined, Role, boolean]>([
    ["MASTER", undefined, "MASTER", false],
    ["MASTER", undefined, "ADMIN", true],
    ["MASTER", undefined, "EMPLOYEE", true],
    ["ADMIN", undefined, "MASTER", false],
    ["ADMIN", undefined, "ADMIN", false],
    ["ADMIN", undefined, "EMPLOYEE", true],
    ["EMPLOYEE", "READ", "EMPLOYEE", false],
    ["EMPLOYEE", "FULL", "EMPLOYEE", true],
  ])(
    "%s (Usuarios %s) changing the status of another %s: %s",
    (role, users, target, expected) => {
      expect(
        canToggleUserStatus(actor(role, users), { id: 2, role: target }),
      ).toBe(expected);
    },
  );

  it("never changes the own status", () => {
    for (const role of ["MASTER", "ADMIN", "EMPLOYEE"] as const) {
      expect(canToggleUserStatus(actor(role, "FULL"), { id: 1, role })).toBe(
        false,
      );
    }
  });
});
