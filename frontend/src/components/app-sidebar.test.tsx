import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Role } from "@/lib/api/types";
import { AppSidebar } from "./app-sidebar";

const location = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
}));

function renderSidebar(role: Role = "MASTER") {
  render(
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar user={{ id: 1, username: "lacuna", role }} />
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
    renderSidebar(role);
    expect(screen.getByRole("link", { name: "Inicio" })).toBeInTheDocument();
    // Every role reads the catalog.
    expect(screen.getByText("Catálogo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Selector" })).toHaveAttribute(
      "href",
      "/catalogo/selector",
    );
    expect(screen.getByRole("link", { name: "Sectores" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Categorías" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Atributos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Etiquetas" })).toBeInTheDocument();
    expect(screen.queryAllByText("Configuraciones")).toHaveLength(
      visible ? 1 : 0,
    );
    expect(screen.queryAllByRole("link", { name: "Usuarios" })).toHaveLength(
      visible ? 1 : 0,
    );
  });

  it.each([
    ["/dashboard", "Inicio"],
    ["/configuraciones/usuarios", "Usuarios"],
    ["/configuraciones/usuarios/7", "Usuarios"],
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
