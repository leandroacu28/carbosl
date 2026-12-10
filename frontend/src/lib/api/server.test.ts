import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { permissionsAt } from "@/test/session-users";

vi.mock("server-only", () => ({}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  // Outside a server request there is nothing to memoize per request.
  cache: <T>(fn: T) => fn,
}));
const cookie = vi.hoisted(() => ({ value: "token" as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: () => (cookie.value ? { value: cookie.value } : undefined),
    }),
}));

const { getSession } = await import("./server");

function answer(status: number, body?: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    ),
  );
}

describe("getSession", () => {
  beforeEach(() => {
    cookie.value = "token";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is unauthenticated without the cookie", async () => {
    cookie.value = undefined;
    expect(await getSession()).toEqual({ status: "unauthenticated" });
  });

  it("returns the user with its levels", async () => {
    const user = {
      id: 3,
      username: "employee",
      role: "EMPLOYEE",
      permissions: permissionsAt("READ"),
    };
    answer(200, user);
    expect(await getSession()).toEqual({ status: "authenticated", user });
  });

  it.each([undefined, null, "FULL", ["READ"]])(
    "does not trust an EMPLOYEE whose levels are %j",
    async (permissions) => {
      answer(200, { id: 3, username: "employee", role: "EMPLOYEE", permissions });
      expect(await getSession()).toEqual({ status: "unavailable" });
    },
  );

  it("keeps MASTER signed in, since its role is not limited by levels", async () => {
    answer(200, { id: 1, username: "lacuna", role: "MASTER" });
    expect(await getSession()).toMatchObject({ status: "authenticated" });
  });

  it("maps 401 and other failures", async () => {
    answer(401);
    expect(await getSession()).toEqual({ status: "unauthenticated" });
    answer(503);
    expect(await getSession()).toEqual({ status: "unavailable" });
  });
});
