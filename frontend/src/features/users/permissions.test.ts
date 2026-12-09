import { describe, expect, it } from "vitest";

import type { Role, User } from "@/lib/api/types";
import {
  assignableRoles,
  canEditUser,
  canManageUsers,
  canToggleUserStatus,
} from "./permissions";

const actor = (role: Role): User => ({ id: 1, username: "actor", role });

describe("user permissions", () => {
  it("limits who manages users", () => {
    expect(canManageUsers("MASTER")).toBe(true);
    expect(canManageUsers("ADMIN")).toBe(true);
    expect(canManageUsers("EMPLOYEE")).toBe(false);
  });

  it("never offers MASTER as an assignable role", () => {
    expect(assignableRoles("MASTER")).toEqual(["ADMIN", "EMPLOYEE"]);
    expect(assignableRoles("ADMIN")).toEqual(["EMPLOYEE"]);
    expect(assignableRoles("EMPLOYEE")).toEqual([]);
  });

  it.each<[Role, Role, boolean]>([
    ["MASTER", "MASTER", false],
    ["MASTER", "ADMIN", true],
    ["MASTER", "EMPLOYEE", true],
    ["ADMIN", "MASTER", false],
    ["ADMIN", "ADMIN", false],
    ["ADMIN", "EMPLOYEE", true],
    ["EMPLOYEE", "EMPLOYEE", false],
  ])("%s editing another %s: %s", (role, target, expected) => {
    expect(canEditUser(actor(role), { id: 2, role: target })).toBe(expected);
  });

  it("allows editing the own account, except to EMPLOYEE", () => {
    expect(canEditUser(actor("MASTER"), { id: 1, role: "MASTER" })).toBe(true);
    expect(canEditUser(actor("ADMIN"), { id: 1, role: "ADMIN" })).toBe(true);
    expect(canEditUser(actor("EMPLOYEE"), { id: 1, role: "EMPLOYEE" })).toBe(
      false,
    );
  });

  it.each<[Role, Role, boolean]>([
    ["MASTER", "MASTER", false],
    ["MASTER", "ADMIN", true],
    ["MASTER", "EMPLOYEE", true],
    ["ADMIN", "MASTER", false],
    ["ADMIN", "ADMIN", false],
    ["ADMIN", "EMPLOYEE", true],
    ["EMPLOYEE", "EMPLOYEE", false],
  ])("%s changing the status of another %s: %s", (role, target, expected) => {
    expect(canToggleUserStatus(actor(role), { id: 2, role: target })).toBe(
      expected,
    );
  });

  it("never changes the own status", () => {
    for (const role of ["MASTER", "ADMIN", "EMPLOYEE"] as const) {
      expect(canToggleUserStatus(actor(role), { id: 1, role })).toBe(false);
    }
  });
});
