import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import EditPermissionProfilePage from "@/app/(protected)/configuraciones/perfiles/[id]/editar/page";
import NewPermissionProfilePage from "@/app/(protected)/configuraciones/perfiles/nuevo/page";
import PermissionProfilesPage from "@/app/(protected)/configuraciones/perfiles/page";
import { Forbidden } from "@/components/forbidden";
import type { Session } from "@/lib/api/server";
import type { Role } from "@/lib/api/types";
import { PermissionProfileEditor } from "./permission-profile-editor";
import { PermissionProfilesView } from "./permission-profiles-view";

// Like Next.js, redirect() and notFound() end the render by throwing.
const navigation = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/navigation", () => ({
  ...navigation,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
const session = vi.hoisted(() => ({
  current: { status: "unauthenticated" } as Session,
  getSession: vi.fn(),
}));
vi.mock("@/lib/api/server", () => ({
  getSession: session.getSession,
}));

const NONE = {
  SELECTOR: "NONE",
  PRODUCTS: "NONE",
  SECTORS: "NONE",
  CATEGORIES: "NONE",
  ATTRIBUTES: "NONE",
  TAGS: "NONE",
  USERS: "NONE",
} as const;

function signIn(role: Role) {
  session.current = {
    status: "authenticated",
    user: { id: 1, username: "user", role, permissions: NONE },
  };
}

const listPage = () => PermissionProfilesPage() as Promise<ReactElement | null>;
const newPage = () =>
  NewPermissionProfilePage() as Promise<ReactElement | null>;
const editPage = (id: string) =>
  EditPermissionProfilePage({
    params: Promise.resolve({ id }),
  }) as Promise<ReactElement | null>;

describe("permission profile pages", () => {
  beforeEach(() => {
    navigation.redirect.mockClear();
    navigation.notFound.mockClear();
    session.getSession.mockReset();
    session.getSession.mockImplementation(() =>
      Promise.resolve(session.current),
    );
  });

  describe.each<[string, () => Promise<ReactElement | null>, string]>([
    ["list", listPage, "/configuraciones/perfiles"],
    ["create", newPage, "/configuraciones/perfiles/nuevo"],
    ["edit", () => editPage("7"), "/configuraciones/perfiles/7/editar"],
  ])("%s page", (_name, render, path) => {
    it("shows Forbidden to EMPLOYEE", async () => {
      signIn("EMPLOYEE");
      const page = await render();
      expect(page?.type).toBe(Forbidden);
    });

    it.each<Role>(["MASTER", "ADMIN"])("renders for %s", async (role) => {
      signIn(role);
      const page = await render();
      expect(page?.type).not.toBe(Forbidden);
      expect(page).not.toBeNull();
    });

    it("sends a signed-out user to the login page, back here after", async () => {
      session.current = { status: "unauthenticated" };
      await expect(render()).rejects.toThrow("NEXT_REDIRECT");
      expect(navigation.redirect).toHaveBeenCalledWith(
        `/login?next=${encodeURIComponent(path)}`,
      );
    });

    it("renders nothing when the API is unavailable", async () => {
      session.current = { status: "unavailable" };
      expect(await render()).toBeNull();
    });
  });

  it("renders the list for ADMIN", async () => {
    signIn("ADMIN");
    expect((await listPage())?.type).toBe(PermissionProfilesView);
  });

  it("renders the create form", async () => {
    signIn("MASTER");
    const page = await newPage();
    expect(page?.type).toBe(PermissionProfileEditor);
    expect(page?.props).toEqual({ mode: "create" });
  });

  it("renders the edit form of the profile in the URL", async () => {
    signIn("ADMIN");
    const page = await editPage("7");
    expect(page?.type).toBe(PermissionProfileEditor);
    expect(page?.props).toEqual({ mode: "edit", profileId: 7 });
  });

  it.each(["abc", "0", "07", "-1", "1.5", "2147483648"])(
    "answers not found for the id %s, before checking the session",
    async (id) => {
      signIn("ADMIN");
      await expect(editPage(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(navigation.notFound).toHaveBeenCalled();
      expect(session.getSession).not.toHaveBeenCalled();
    },
  );
});
