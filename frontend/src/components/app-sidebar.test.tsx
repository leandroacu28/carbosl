import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PermissionMap, Role, SessionUser } from "@/lib/api/types";
import {
  admin,
  employee,
  master,
  permissionsAt,
  sessionUser,
} from "@/test/session-users";
import { AppSidebar } from "./app-sidebar";

const location = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
}));

const ACTORS: Record<Role, SessionUser> = {
  MASTER: master,
  ADMIN: admin,
  EMPLOYEE: employee,
};

function renderSidebar(user: SessionUser = master) {
  render(
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar user={user} />
        <SidebarTrigger />
      </SidebarProvider>
    </TooltipProvider>,
  );
}

function stubViewport(mobile: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    matches: mobile,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("AppSidebar", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    location.pathname = "/dashboard";
    stubViewport(false);
  });

  it("gives every button an accessible name", () => {
    renderSidebar();
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAccessibleName();
    }
  });

  it.each<[Role, boolean]>([
    ["MASTER", true],
    ["ADMIN", true],
    ["EMPLOYEE", false],
  ])("shows the settings group to %s: %s", (role, visible) => {
    renderSidebar(ACTORS[role]);
    expect(screen.getByRole("link", { name: "Inicio" })).toBeInTheDocument();
    // The EMPLOYEE fixture reads the whole catalog and has no Usuarios.
    const management = screen.getByRole("list", { name: "Gestión" });
    expect(
      within(management)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Selector", "Productos", "Sectores", "Categorías"]);
    const catalog = screen.getByRole("list", { name: "Catálogo" });
    expect(
      within(catalog)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Atributos", "Etiquetas"]);
    expect(screen.getByRole("link", { name: "Selector" })).toHaveAttribute(
      "href",
      "/catalogo/selector",
    );
    expect(screen.getByRole("link", { name: "Sectores" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Categorías" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Atributos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Etiquetas" })).toBeInTheDocument();
    expect(screen.queryAllByText("Configuraciones")).toHaveLength(
      visible ? 1 : 0,
    );
    expect(screen.queryAllByRole("link", { name: "Usuarios" })).toHaveLength(
      visible ? 1 : 0,
    );
    const profiles = screen.queryAllByRole("link", {
      name: "Perfiles de permisos",
    });
    expect(profiles).toHaveLength(visible ? 1 : 0);
    if (visible) {
      expect(profiles[0]).toHaveAttribute("href", "/configuraciones/perfiles");
    }
  });

  const employeeWith = (permissions: Partial<PermissionMap>) =>
    sessionUser(
      { id: 3, username: "employee", role: "EMPLOYEE" },
      { ...permissionsAt("NONE"), ...permissions },
    );
  const links = () =>
    screen.getAllByRole("link").map((link) => link.textContent);

  it("shows an EMPLOYEE only the sections its profile opens", () => {
    renderSidebar(
      employeeWith({ PRODUCTS: "READ", TAGS: "FULL", USERS: "READ" }),
    );
    expect(links()).toEqual(["Inicio", "Productos", "Etiquetas", "Usuarios"]);
    expect(screen.getByText("Gestión")).toBeInTheDocument();
    expect(screen.getByText("Catálogo")).toBeInTheDocument();
    expect(screen.getByText("Configuraciones")).toBeInTheDocument();
  });

  it("hides the groups that would be empty", () => {
    renderSidebar(employeeWith({}));
    // The home page stays for everyone.
    expect(links()).toEqual(["Inicio"]);
    expect(screen.queryByText("Gestión")).not.toBeInTheDocument();
    expect(screen.queryByText("Catálogo")).not.toBeInTheDocument();
    expect(screen.queryByText("Configuraciones")).not.toBeInTheDocument();
  });

  it("keeps the profiles to MASTER and ADMIN, even with FULL everywhere", () => {
    renderSidebar(employeeWith(permissionsAt("FULL")));
    expect(screen.getByRole("link", { name: "Usuarios" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Perfiles de permisos" }),
    ).not.toBeInTheDocument();
    expect(links()).toHaveLength(8);
  });

  it.each([
    ["/dashboard", "Inicio"],
    ["/configuraciones/usuarios", "Usuarios"],
    ["/configuraciones/usuarios/7", "Usuarios"],
    ["/configuraciones/perfiles", "Perfiles de permisos"],
    ["/configuraciones/perfiles/4/editar", "Perfiles de permisos"],
    ["/catalogo/selector", "Selector"],
    ["/catalogo/sectores", "Sectores"],
    ["/catalogo/categorias", "Categorías"],
    ["/catalogo/atributos", "Atributos"],
    ["/catalogo/etiquetas", "Etiquetas"],
    ["/catalogo/sectores/3/plantilla", "Sectores"],
  ])("marks the active item for %s", (pathname, label) => {
    location.pathname = pathname;
    renderSidebar();
    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([label]);
  });

  it("closes the mobile sheet after navigating", async () => {
    stubViewport(true);
    renderSidebar();
    await userEvent.click(screen.getByRole("button"));
    const link = await screen.findByRole("link", { name: "Usuarios" });
    link.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(link);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});
