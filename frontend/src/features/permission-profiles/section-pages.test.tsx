import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AttributesPage from "@/app/(protected)/catalogo/atributos/page";
import CategoriesPage from "@/app/(protected)/catalogo/categorias/page";
import TagsPage from "@/app/(protected)/catalogo/etiquetas/page";
import EditSheetPage from "@/app/(protected)/catalogo/productos/[id]/editar/page";
import ProductSheetPage from "@/app/(protected)/catalogo/productos/[id]/page";
import NewProductPage from "@/app/(protected)/catalogo/productos/nuevo/page";
import ProductsPage from "@/app/(protected)/catalogo/productos/page";
import SectorTemplatePage from "@/app/(protected)/catalogo/sectores/[id]/plantilla/page";
import SectorsPage from "@/app/(protected)/catalogo/sectores/page";
import SelectorPage from "@/app/(protected)/catalogo/selector/page";
import UsersPage from "@/app/(protected)/configuraciones/usuarios/page";
import { Forbidden } from "@/components/forbidden";
import type { Session } from "@/lib/api/server";
import type { PermissionLevel, PermissionSection, Role } from "@/lib/api/types";
import { permissionsAt, sessionUser } from "@/test/session-users";

// Like Next.js, redirect() ends the render by throwing.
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
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
const session = vi.hoisted(() => ({
  current: { status: "unauthenticated" } as Session,
}));
vi.mock("@/lib/api/server", () => ({
  getSession: () => Promise.resolve(session.current),
}));

type Page = () => Promise<ReactElement | null>;
type SearchParams = Record<string, string | string[] | undefined>;
const withId = (
  page: (props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<SearchParams>;
  }) => unknown,
  searchParams: SearchParams = {},
) =>
  (() =>
    page({
      params: Promise.resolve({ id: "7" }),
      searchParams: Promise.resolve(searchParams),
    })) as Page;

/** Pages that a section opens from READ. */
const READ_PAGES: [string, PermissionSection, Page][] = [
  [
    "selector",
    "SELECTOR",
    () =>
      SelectorPage({ searchParams: Promise.resolve({}) }) as ReturnType<Page>,
  ],
  ["productos", "PRODUCTS", ProductsPage as Page],
  ["productos/[id]", "PRODUCTS", withId(ProductSheetPage)],
  ["sectores", "SECTORS", SectorsPage as Page],
  ["sectores/[id]/plantilla", "SECTORS", withId(SectorTemplatePage)],
  ["categorias", "CATEGORIES", CategoriesPage as Page],
  ["atributos", "ATTRIBUTES", AttributesPage as Page],
  ["etiquetas", "TAGS", TagsPage as Page],
  ["usuarios", "USERS", UsersPage as Page],
];

/** Pages that only change products, and where a reader is sent instead. */
const FULL_PAGES: [string, Page, string][] = [
  ["productos/nuevo", NewProductPage as Page, "/catalogo/productos"],
  ["productos/[id]/editar", withId(EditSheetPage), "/catalogo/productos/7"],
];

function signIn(
  role: Role,
  section?: PermissionSection,
  level?: PermissionLevel,
) {
  // Everything else FULL, so only the section under test can refuse.
  const permissions = {
    ...permissionsAt("FULL"),
    ...(section && { [section]: level }),
  };
  session.current = {
    status: "authenticated",
    user: sessionUser({ id: 3, username: "user", role }, permissions),
  };
}

describe("section pages", () => {
  beforeEach(() => {
    navigation.redirect.mockClear();
  });

  describe.each(READ_PAGES)("%s", (_name, section, render) => {
    it("shows Forbidden to an EMPLOYEE without access", async () => {
      signIn("EMPLOYEE", section, "NONE");
      expect((await render())?.type).toBe(Forbidden);
    });

    it.each<PermissionLevel>(["READ", "FULL"])(
      "renders for an EMPLOYEE at %s",
      async (level) => {
        signIn("EMPLOYEE", section, level);
        const page = await render();
        expect(page).not.toBeNull();
        expect(page?.type).not.toBe(Forbidden);
      },
    );

    it.each<Role>(["MASTER", "ADMIN"])("renders for %s", async (role) => {
      signIn(role);
      const page = await render();
      expect(page).not.toBeNull();
      expect(page?.type).not.toBe(Forbidden);
    });
  });

  describe.each(FULL_PAGES)("%s", (_name, render, readerPath) => {
    it("shows Forbidden to an EMPLOYEE without access to products", async () => {
      signIn("EMPLOYEE", "PRODUCTS", "NONE");
      expect((await render())?.type).toBe(Forbidden);
    });

    it("sends a reader of products to the sheet it can see", async () => {
      signIn("EMPLOYEE", "PRODUCTS", "READ");
      await expect(render()).rejects.toThrow("NEXT_REDIRECT");
      expect(navigation.redirect).toHaveBeenCalledWith(readerPath);
    });

    it.each<Role>(["MASTER", "ADMIN", "EMPLOYEE"])(
      "renders the editor for %s with FULL",
      async (role) => {
        signIn(role, "PRODUCTS", "FULL");
        const page = await render();
        expect(page).not.toBeNull();
        expect(page?.type).not.toBe(Forbidden);
      },
    );
  });

  describe("productos/[id]/editar with a new revision draft", () => {
    const draft = { nueva: "4", fecha: "2026-12-07", detalle: "Cambio de proveedor." };

    it("passes a valid draft to the editor", async () => {
      signIn("ADMIN");
      const page = await withId(EditSheetPage, draft)();
      expect(page?.props).toMatchObject({
        mode: "edit",
        productId: 7,
        draft: { number: 4, date: "2026-12-07", detail: "Cambio de proveedor." },
      });
    });

    it.each<[string, SearchParams]>([
      ["a number that is not a number", { ...draft, nueva: "x" }],
      ["a malformed date", { ...draft, fecha: "07/12/2026" }],
      ["a blank detail", { ...draft, detalle: "  " }],
      ["a missing detail", { nueva: "4", fecha: "2026-12-07" }],
      ["a base that is not a number", { ...draft, base: "x" }],
      ["an empty base", { ...draft, base: "" }],
      ["a repeated base", { ...draft, base: ["1", "2"] }],
      ["a base that is not older than the draft", { ...draft, base: "4" }],
    ])("sends %s back to the product", async (_label, params) => {
      signIn("ADMIN");
      await expect(withId(EditSheetPage, params)()).rejects.toThrow("NEXT_REDIRECT");
      expect(navigation.redirect).toHaveBeenCalledWith("/catalogo/productos/7");
    });

    it("keeps the draft across the login", async () => {
      session.current = { status: "unauthenticated" };
      await expect(withId(EditSheetPage, draft)()).rejects.toThrow("NEXT_REDIRECT");
      const target = new URL(
        String(navigation.redirect.mock.calls[0]?.[0]),
        "http://localhost",
      ).searchParams.get("next");
      expect(target).toBe(
        "/catalogo/productos/7/editar?nueva=4&fecha=2026-12-07&detalle=Cambio+de+proveedor.",
      );
    });

    it("passes the revision a draft copies to the editor", async () => {
      signIn("ADMIN");
      const page = await withId(EditSheetPage, { ...draft, base: "2" })();
      expect(page?.props).toMatchObject({
        draft: { number: 4, date: "2026-12-07", detail: "Cambio de proveedor.", base: 2 },
      });
    });

    it("keeps the copied revision across the login", async () => {
      session.current = { status: "unauthenticated" };
      await expect(
        withId(EditSheetPage, { ...draft, base: "2" })(),
      ).rejects.toThrow("NEXT_REDIRECT");
      const target = new URL(
        String(navigation.redirect.mock.calls[0]?.[0]),
        "http://localhost",
      ).searchParams.get("next");
      expect(target).toBe(
        "/catalogo/productos/7/editar?nueva=4&fecha=2026-12-07&detalle=Cambio+de+proveedor.&base=2",
      );
    });
  });
});
