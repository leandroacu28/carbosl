import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";

import { api, ApiError } from "@/lib/api/client";
import type {
  Page,
  PermissionMap,
  PermissionProfile,
  PermissionProfileDetail,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { PermissionProfilesView } from "./permission-profiles-view";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

const advisor: PermissionMap = {
  SELECTOR: "FULL",
  PRODUCTS: "READ",
  SECTORS: "READ",
  CATEGORIES: "READ",
  ATTRIBUTES: "NONE",
  TAGS: "READ",
  USERS: "NONE",
};
const profile = (
  id: number,
  name: string,
  permissions: PermissionMap,
  isActive = true,
): PermissionProfile => ({
  id,
  name,
  isActive,
  permissions,
  createdAt: "2026-12-04T12:00:00.000Z",
  updatedAt: "2026-12-04T12:00:00.000Z",
  creator: { id: 2, username: "admin" },
  updater: null,
});
const none: PermissionMap = {
  SELECTOR: "NONE",
  PRODUCTS: "NONE",
  SECTORS: "NONE",
  CATEGORIES: "NONE",
  ATTRIBUTES: "NONE",
  TAGS: "NONE",
  USERS: "NONE",
};
const rows = [
  profile(1, "Asesor técnico", advisor),
  profile(2, "Visitante", none, false),
];
const pageOf = (
  items: PermissionProfile[],
  total = items.length,
): Page<PermissionProfile> => ({ items, total, page: 1, pageSize: 20 });

describe("PermissionProfilesView", () => {
  let list: MockInstance<typeof api.permissionProfiles.list>;

  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [
      router.push,
      router.replace,
      toast.success,
      toast.info,
      toast.error,
    ]) {
      mock.mockReset();
    }
    list = vi
      .spyOn(api.permissionProfiles, "list")
      .mockResolvedValue(pageOf(rows));
  });

  async function pick(name: string, item: string) {
    render(<PermissionProfilesView />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: `Acciones de ${name}` }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: item }));
  }

  it("shows the rows with an access summary and status", async () => {
    render(<PermissionProfilesView />);
    expect(screen.getByText("Cargando perfiles…")).toBeInTheDocument();
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Nombre", "Accesos", "Estado", "Acciones"]);
    const row = screen.getByText("Asesor técnico").closest("tr")!;
    expect(within(row).getByText("1 total · 4 lectura")).toBeInTheDocument();
    expect(within(row).getByText("Activo")).toBeInTheDocument();
    const inactive = screen.getByText("Visitante").closest("tr")!;
    expect(within(inactive).getByText("Sin acceso")).toBeInTheDocument();
    expect(within(inactive).getByText("Inactivo")).toBeInTheDocument();
    expect(screen.getByText("2 perfiles")).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
  });

  it("shows the empty state", async () => {
    list.mockResolvedValue(pageOf([]));
    render(<PermissionProfilesView />);
    expect(
      await screen.findByText("Aún no hay perfiles de permisos."),
    ).toBeInTheDocument();
  });

  it("filters by status from the first page, and clears", async () => {
    render(<PermissionProfilesView />);
    await screen.findByRole("table");
    const status = screen.getByRole("combobox", { name: "Filtrar por estado" });
    expect(status).toHaveValue("active");
    await userEvent.selectOptions(status, "Inactivos");
    expect(list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: false },
      expect.any(AbortSignal),
    );
    await userEvent.selectOptions(status, "Todos los estados");
    expect(list.mock.lastCall?.[0]).not.toHaveProperty("isActive");
    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
  });

  it("navigates to the create page", async () => {
    render(<PermissionProfilesView />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Nuevo perfil" }),
    );
    expect(router.push).toHaveBeenCalledWith("/configuraciones/perfiles/nuevo");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    ["Asesor técnico", ["Editar", "Información", "Dar de baja"]],
    ["Visitante", ["Editar", "Información", "Dar de alta"]],
  ])("offers the row actions of %s", async (name, items) => {
    render(<PermissionProfilesView />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: `Acciones de ${name}` }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(items);
  });

  it("navigates to the edit page", async () => {
    await pick("Asesor técnico", "Editar");
    expect(router.push).toHaveBeenCalledWith(
      "/configuraciones/perfiles/1/editar",
    );
  });

  it("shows who created and last edited the profile", async () => {
    const detail: PermissionProfileDetail = {
      ...rows[0]!,
      createdAt: "2026-12-01T13:05:00.000Z",
      updatedAt: "2026-12-02T18:40:00.000Z",
      creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
      updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
    };
    const get = vi
      .spyOn(api.permissionProfiles, "get")
      .mockResolvedValue(detail);
    await pick("Asesor técnico", "Información");
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByRole("heading", { name: "Información del perfil" }),
    ).toBeInTheDocument();
    expect(
      await dialog.findByText(
        `lacuna · ${formatDateTime("2026-12-01T13:05:00.000Z")}`,
      ),
    ).toBeInTheDocument();
    expect(
      dialog.getByText(
        `Ana Pérez · ${formatDateTime("2026-12-02T18:40:00.000Z")}`,
      ),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(1, expect.any(AbortSignal));
  });

  describe("dar de baja", () => {
    it("deactivates, reloads and offers to undo", async () => {
      const update = vi
        .spyOn(api.permissionProfiles, "update")
        .mockResolvedValue({ ...rows[0]!, creator: null, updater: null });
      await pick("Asesor técnico", "Dar de baja");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(1, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Asesor técnico se dio de baja.",
          expect.objectContaining({
            position: "bottom-right",
            action: expect.objectContaining({ label: "Deshacer" }),
          }),
        ),
      );
      expect(list).toHaveBeenCalledTimes(2);

      const [, options] = toast.success.mock.calls[0];
      options.action.onClick();
      await waitFor(() =>
        expect(update).toHaveBeenLastCalledWith(1, { isActive: true }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenLastCalledWith(
          "Asesor técnico se dio de alta.",
          { position: "bottom-right" },
        ),
      );
    });

    it("reports an undo that fails", async () => {
      const update = vi
        .spyOn(api.permissionProfiles, "update")
        .mockResolvedValueOnce({ ...rows[0]!, creator: null, updater: null })
        .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."));
      await pick("Asesor técnico", "Dar de baja");
      await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));

      const [, options] = toast.success.mock.calls[0];
      options.action.onClick();
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("Sin base de datos.", {
          position: "bottom-right",
        }),
      );
      expect(update).toHaveBeenLastCalledWith(1, { isActive: true });
      // No second success, and the list is not reloaded again.
      expect(toast.success).toHaveBeenCalledTimes(1);
      expect(list).toHaveBeenCalledTimes(2);
    });

    it("reactivates an inactive profile", async () => {
      const update = vi
        .spyOn(api.permissionProfiles, "update")
        .mockResolvedValue({ ...rows[1]!, creator: null, updater: null });
      await pick("Visitante", "Dar de alta");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(2, { isActive: true }),
      );
    });

    it("shows the server message when the profile is in use", async () => {
      const message =
        "No se puede desactivar el perfil porque lo usan 3 empleados activos. Asígneles otro perfil antes de desactivarlo.";
      vi.spyOn(api.permissionProfiles, "update").mockRejectedValue(
        new ApiError(409, message, "isActive"),
      );
      await pick("Asesor técnico", "Dar de baja");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(message, {
          position: "bottom-right",
        }),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(1);
    });

    it("sends an expired session to the login page", async () => {
      vi.spyOn(api, "logout").mockResolvedValue(undefined);
      vi.spyOn(api.permissionProfiles, "update").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      await pick("Asesor técnico", "Dar de baja");
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(
          expect.stringMatching(/^\/login\?/),
        ),
      );
      expect(toast.error).not.toHaveBeenCalled();
    });
  });
});
