import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/(protected)/dashboard/page";
import type { Session } from "@/lib/api/server";
import { api, ApiError } from "@/lib/api/client";
import type { DashboardSummary } from "@/lib/api/types";
import { admin, employee, sessionUser } from "@/test/session-users";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
}));
const session = vi.hoisted(() => ({
  current: { status: "unauthenticated" } as Session,
}));
vi.mock("@/lib/api/server", () => ({
  getSession: () => Promise.resolve(session.current),
}));

const summary: DashboardSummary = {
  products: { active: 42, inactive: 3 },
  revisionsThisMonth: 7,
  revisionsLastMonth: 5,
  bySector: [
    { sectorId: 2, name: "Monolíticos", active: 30 },
    { sectorId: 1, name: "Terminados Aglomerados", active: 0 },
  ],
  recentRevisions: [
    {
      productId: 9,
      productName: "Ladrillo 70",
      code: "A023",
      number: 5,
      date: "2026-12-01",
      createdAt: "2026-12-02T11:30:00.000Z",
      author: {
        id: 2,
        username: "agomez",
        firstName: "Ana",
        lastName: "Gómez",
      },
    },
  ],
};

async function renderPage(user = admin) {
  session.current = { status: "authenticated", user };
  render(await DashboardPage());
}

function panel(name: string) {
  return within(screen.getByRole("region", { name }));
}

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    router.replace.mockReset();
  });

  it("shows the indicators from the summary", async () => {
    vi.spyOn(api.dashboard, "summary").mockResolvedValue(summary);
    await renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Inicio" }));
    const active = await screen.findByText("Productos activos");
    const tile = (label: HTMLElement) => label.parentElement as HTMLElement;
    expect(tile(active)).toHaveTextContent("42");
    expect(tile(active)).toHaveTextContent("3 inactivos");
    const revisions = tile(screen.getByText("Fichas actualizadas este mes"));
    expect(revisions).toHaveTextContent("7");
    expect(revisions).toHaveTextContent("+2 vs. mes anterior");
    expect(screen.queryByText("Datos incompletos")).toBeNull();
  });

  it("shows the products per sector and the recent activity", async () => {
    vi.spyOn(api.dashboard, "summary").mockResolvedValue(summary);
    await renderPage();

    await screen.findByText("Productos activos");
    const sectors = panel("Productos por sector");
    expect(
      sectors.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["Monolíticos30", "Terminados Aglomerados0"]);
    const activity = panel("Actividad reciente");
    expect(activity.getByRole("link", { name: /Ladrillo 70/ })).toHaveAttribute(
      "href",
      "/catalogo/productos/9",
    );
    expect(activity.getByText(/Rev\.5 · 01\/12\/2026/)).toBeVisible();
    expect(activity.getByText(/Ana Gómez/)).toBeVisible();
  });

  it("keeps a plain welcome for a user without access to products", async () => {
    const load = vi.spyOn(api.dashboard, "summary");
    await renderPage(
      sessionUser(
        { id: 5, username: "visor", role: "EMPLOYEE" },
        { PRODUCTS: "NONE" },
      ),
    );

    expect(screen.getByText("Bienvenido, visor.")).toBeVisible();
    expect(screen.queryByText("Productos activos")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it("shows the board to an employee who can read products", async () => {
    vi.spyOn(api.dashboard, "summary").mockResolvedValue(summary);
    await renderPage(employee);
    expect(await screen.findByText("Productos activos")).toBeVisible();
  });

  it("reports a failed load and retries", async () => {
    const load = vi
      .spyOn(api.dashboard, "summary")
      .mockRejectedValueOnce(new ApiError(500, "Error del servidor."))
      .mockResolvedValue(summary);
    await renderPage();

    expect(
      await screen.findByText("No se pudo cargar el tablero"),
    ).toBeVisible();
    expect(screen.getByText("Error del servidor.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Productos activos")).toBeVisible();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
