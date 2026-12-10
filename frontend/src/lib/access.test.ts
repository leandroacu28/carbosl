import { describe, expect, it } from "vitest";

import type { PermissionLevel } from "@/lib/api/types";
import { permissionsAt, sessionUser } from "@/test/session-users";
import { type Access, can, canReadAll, isAdministrator } from "./access";

const employeeAt = (level: PermissionLevel) =>
  sessionUser(
    { id: 3, username: "employee", role: "EMPLOYEE" },
    permissionsAt(level),
  );

describe("can", () => {
  it.each<[PermissionLevel, boolean, boolean]>([
    ["NONE", false, false],
    ["READ", true, false],
    ["FULL", true, true],
  ])("an EMPLOYEE at %s reads: %s, changes: %s", (level, read, full) => {
    const user = employeeAt(level);
    expect(can(user, "PRODUCTS", "READ")).toBe(read);
    expect(can(user, "PRODUCTS", "FULL")).toBe(full);
  });

  it("checks each section on its own", () => {
    const user = sessionUser(
      { id: 3, username: "employee", role: "EMPLOYEE" },
      { ...permissionsAt("NONE"), TAGS: "FULL" },
    );
    expect(can(user, "TAGS", "FULL")).toBe(true);
    expect(can(user, "SECTORS", "READ")).toBe(false);
  });

  it.each(["MASTER", "ADMIN"] as const)(
    "never limits %s, whatever the map says",
    (role) => {
      const user = sessionUser(
        { id: 1, username: "boss", role },
        permissionsAt("NONE"),
      );
      expect(can(user, "USERS", "FULL")).toBe(true);
      expect(isAdministrator(role)).toBe(true);
    },
  );

  it("fails closed when the levels are missing", () => {
    const broken = { role: "EMPLOYEE" } as unknown as Access;
    expect(can(broken, "PRODUCTS", "READ")).toBe(false);
    const partial = {
      role: "EMPLOYEE",
      permissions: { PRODUCTS: "FULL" },
    } as unknown as Access;
    expect(can(partial, "PRODUCTS", "FULL")).toBe(true);
    expect(can(partial, "TAGS", "READ")).toBe(false);
  });

  it("does not treat EMPLOYEE as an administrator", () => {
    expect(isAdministrator("EMPLOYEE")).toBe(false);
  });
});

describe("canReadAll", () => {
  it("needs READ in every listed section", () => {
    const user = sessionUser(
      { id: 3, username: "employee", role: "EMPLOYEE" },
      { ...permissionsAt("NONE"), SECTORS: "READ", CATEGORIES: "FULL" },
    );
    expect(canReadAll(user, ["SECTORS", "CATEGORIES"])).toBe(true);
    expect(canReadAll(user, ["SECTORS", "ATTRIBUTES"])).toBe(false);
    expect(canReadAll(user, [])).toBe(true);
  });
});
