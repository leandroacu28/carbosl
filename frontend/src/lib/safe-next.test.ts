import { describe, expect, it } from "vitest";

import { DEFAULT_PATH, safeNextPath } from "./safe-next";

describe("safeNextPath", () => {
  it.each([
    "/dashboard",
    "/dashboard/a?b=1&c=2#d",
    "/configuraciones/usuarios",
    "/other",
  ])("keeps the local path %s", (value) => {
    expect(safeNextPath(value)).toBe(value);
  });

  it.each([
    undefined,
    null,
    ["/dashboard", "/other"],
    "",
    "dashboard",
    "https://evil.example",
    "javascript:alert(1)",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/ok\\..\\evil",
    "/\t/evil.example",
    "/\n/evil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    "/login",
    "/login?next=/dashboard",
    "/init",
    "/api/auth/logout",
  ])("falls back for %j", (value) => {
    expect(safeNextPath(value)).toBe(DEFAULT_PATH);
  });
});
