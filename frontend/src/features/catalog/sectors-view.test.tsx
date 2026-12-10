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
import type { Page, Sector, SectorDetail, SessionUser } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { admin, employee, master, sessionUser } from "@/test/session-users";

/** An EMPLOYEE whose profile only changes sectors. */
const sectorEditor = sessionUser(
  { id: 4, username: "editor", role: "EMPLOYEE" },
  { SECTORS: "FULL" },
);
/** Changes every section but sectors, which it only reads. */
const sectorReader = sessionUser(
  { id: 5, username: "reader", role: "EMPLOYEE" },
  { PRODUCTS: "FULL", CATEGORIES: "FULL", ATTRIBUTES: "FULL", USERS: "FULL" },
);
import { SectorsView } from "./sectors-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));


const sector = (id: number, name: string, isActive = true): Sector => ({
  id,
  name,
  isActive,
  createdAt: "2026-12-04T12:00:00.000Z",
  updatedAt: "2026-12-04T12:00:00.000Z",
  creator: id === 1 ? null : { id: 2, username: "admin" },
  updater: null,
});
const rows = [
  sector(1, "Preformados"),
  sector(2, "Terminados Básicos", false),
];
const pageOf = (items: Sector[], total = items.length): Page<Sector> => ({
  items,
  total,
  page: 1,
  pageSize: 20,
});

describe("SectorsView", () => {
  let list: MockInstance<typeof api.sectors.list>;

  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [router.replace, toast.success, toast.info]) {
      mock.mockReset();
    }
    list = vi.spyOn(api.sectors, "list").mockResolvedValue(pageOf(rows));
  });

  async function open(name?: string) {
    render(<SectorsView actor={admin} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", {
        name: name ? `Acciones de ${name}` : "Nuevo sector",
      }),
    );
    if (name) {
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Editar" }),
      );
    }
    return within(await screen.findByRole("dialog"));
  }

  describe("list", () => {
    it("shows a skeleton, then the rows with status and creator", async () => {
      render(<SectorsView actor={admin} />);
      expect(screen.getByText("Cargando sectores…")).toBeInTheDocument();
      const row = (await screen.findByText("Preformados")).closest("tr")!;
      expect(within(row).getByText("Activo")).toBeInTheDocument();
      expect(within(row).getByText("—")).toBeInTheDocument();
      const inactive = screen.getByText("Terminados Básicos").closest("tr")!;
      expect(within(inactive).getByText("Inactivo")).toBeInTheDocument();
      expect(screen.getByText("2 sectores")).toBeInTheDocument();
      expect(list).toHaveBeenCalledWith(
        { page: 1, pageSize: 20, search: "", isActive: true },
        expect.any(AbortSignal),
      );
    });

    it("shows the empty state", async () => {
      list.mockResolvedValue(pageOf([]));
      render(<SectorsView actor={admin} />);
      expect(await screen.findByText("Aún no hay sectores.")).toBeInTheDocument();
    });

    it("shows the error and retries", async () => {
      list.mockRejectedValueOnce(new ApiError(503, "Sin base de datos."));
      render(<SectorsView actor={admin} />);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Sin base de datos.",
      );
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByRole("table")).toBeInTheDocument();
    });

    it("searches after a pause from the first page, and clears", async () => {
      list.mockResolvedValue(pageOf(rows, 45));
      render(<SectorsView actor={admin} />);
      await screen.findByRole("table");
      await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Limpiar" }),
      ).not.toBeInTheDocument();

      const search = screen.getByRole("searchbox", { name: "Buscar sectores" });
      await userEvent.type(search, " mono ");
      await waitFor(() =>
        expect(list).toHaveBeenLastCalledWith(
          { page: 1, pageSize: 20, search: "mono", isActive: true },
          expect.any(AbortSignal),
        ),
      );

      await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 20, search: "", isActive: true },
        expect.any(AbortSignal),
      );
      expect(search).toHaveValue("");
      expect(search).toHaveFocus();
    });

    it("shows active sectors by default", async () => {
      render(<SectorsView actor={admin} />);
      await screen.findByRole("table");
      expect(
        screen.getByRole("combobox", { name: "Filtrar por estado" }),
      ).toHaveValue("active");
      expect(
        screen.queryByRole("button", { name: "Limpiar" }),
      ).not.toBeInTheDocument();
    });

    it("filters by status from the first page, and clears", async () => {
      list.mockResolvedValue(pageOf(rows, 45));
      render(<SectorsView actor={admin} />);
      await screen.findByRole("table");
      await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();

      const status = screen.getByRole("combobox", { name: "Filtrar por estado" });
      await userEvent.selectOptions(status, "Inactivos");
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 20, search: "", isActive: false },
        expect.any(AbortSignal),
      );
      await userEvent.selectOptions(status, "Todos los estados");
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 20, search: "" },
        expect.any(AbortSignal),
      );
      expect(list.mock.lastCall?.[0]).not.toHaveProperty("isActive");

      await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 20, search: "", isActive: true },
        expect.any(AbortSignal),
      );
      expect(status).toHaveValue("active");
    });

    it("says so when the status filter hides every sector", async () => {
      list.mockResolvedValue(pageOf([]));
      render(<SectorsView actor={admin} />);
      await userEvent.selectOptions(
        await screen.findByRole("combobox", { name: "Filtrar por estado" }),
        "Inactivos",
      );
      expect(
        await screen.findByText(
          "No se encontraron sectores con los filtros aplicados.",
        ),
      ).toBeInTheDocument();
    });

    it("changes the page size from the first page", async () => {
      render(<SectorsView actor={admin} />);
      await screen.findByRole("table");
      await userEvent.selectOptions(
        screen.getByRole("combobox", { name: "Por página" }),
        "50",
      );
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 50, search: "", isActive: true },
        expect.any(AbortSignal),
      );
    });

    it("is read-only for EMPLOYEE, who can still open the template", async () => {
      render(<SectorsView actor={employee} />);
      await screen.findByRole("table");
      expect(
        screen.queryByRole("button", { name: "Nuevo sector" }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Acciones de Preformados" }),
      );
      expect(
        screen.queryByRole("menuitem", { name: "Editar" }),
      ).not.toBeInTheDocument();
      expect(
        await screen.findByRole("menuitem", { name: "Plantilla" }),
      ).toHaveAttribute("href", "/catalogo/sectores/1/plantilla");
    });

    it("links each sector to its template", async () => {
      render(<SectorsView actor={admin} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: "Acciones de Terminados Básicos" }),
      );
      expect(
        await screen.findByRole("menuitem", { name: "Editar" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("menuitem", { name: "Plantilla" }),
      ).toHaveAttribute("href", "/catalogo/sectores/2/plantilla");
    });
  });

  describe("create", () => {
    it("validates before calling the API", async () => {
      const create = vi.spyOn(api.sectors, "create");
      const form = await open();
      expect(form.queryByLabelText("Activo")).not.toBeInTheDocument();
      expect(form.getByLabelText("Nombre")).toHaveAttribute(
        "placeholder",
        "Ej.: Terminados Monolíticos",
      );
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      expect(await form.findByText("Ingrese el nombre.")).toBeInTheDocument();
      expect(create).not.toHaveBeenCalled();
    });

    it("sends the trimmed name, closes, restores focus and reloads", async () => {
      const create = vi
        .spyOn(api.sectors, "create")
        .mockResolvedValue(sector(9, "Nuevo"));
      const form = await open();
      await userEvent.type(form.getByLabelText("Nombre"), "  Nuevo ");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(create).toHaveBeenCalledWith({ name: "Nuevo", isActive: true });
      expect(toast.success).toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(2);
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Nuevo sector" }),
        ).toHaveFocus(),
      );
    });

    it("attaches a duplicate name to its field", async () => {
      vi.spyOn(api.sectors, "create").mockRejectedValue(
        new ApiError(409, "Ya existe un sector con ese nombre.", "name"),
      );
      const form = await open();
      await userEvent.type(form.getByLabelText("Nombre"), "Preformados");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      expect(
        await form.findByText("Ya existe un sector con ese nombre."),
      ).toBeInTheDocument();
      expect(form.getByLabelText("Nombre")).toBeInvalid();
      expect(form.getByLabelText("Nombre")).toHaveFocus();
    });

    it("shows other errors in the form", async () => {
      vi.spyOn(api.sectors, "create").mockRejectedValue(
        new ApiError(403, "Sin permisos."),
      );
      const form = await open();
      await userEvent.type(form.getByLabelText("Nombre"), "X");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      expect(await form.findByRole("alert")).toHaveTextContent("Sin permisos.");
    });
  });

  describe("edit", () => {
    it("sends only the changed fields", async () => {
      const update = vi
        .spyOn(api.sectors, "update")
        .mockResolvedValue(sector(1, "Preformados", false));
      const form = await open("Preformados");
      expect(form.getByLabelText("Nombre")).toHaveValue("Preformados");
      await userEvent.click(form.getByLabelText("Activo"));
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(1, { isActive: false }),
      );
    });

    it("does not call the API without changes", async () => {
      const update = vi.spyOn(api.sectors, "update");
      const form = await open("Preformados");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(toast.info).toHaveBeenCalled());
      expect(update).not.toHaveBeenCalled();
    });
  });
});

describe("SectorsView status and information", () => {
  let list: MockInstance<typeof api.sectors.list>;

  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [
      router.replace,
      toast.success,
      toast.info,
      toast.error,
    ]) {
      mock.mockReset();
    }
    list = vi.spyOn(api.sectors, "list").mockResolvedValue(pageOf(rows));
  });

  it.each([
    [sectorEditor, true],
    [sectorReader, false],
  ])("offers to create sectors with FULL in Sectores (%o)", async (actor, shown) => {
    render(<SectorsView actor={actor} />);
    await screen.findByRole("table");
    expect(
      screen.queryAllByRole("button", { name: "Nuevo sector" }),
    ).toHaveLength(shown ? 1 : 0);
  });

  async function pick(actor: SessionUser, name: string, item: string) {
    render(<SectorsView actor={actor} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: `Acciones de ${name}` }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: item }));
  }

  it.each([
    [master, ["Editar","Plantilla", "Información", "Dar de baja"]],
    [admin, ["Editar","Plantilla", "Información", "Dar de baja"]],
    [employee, ["Plantilla", "Información"]],
    // FULL in Sectores is what counts, not the role nor other sections.
    [sectorEditor, ["Editar", "Plantilla", "Información", "Dar de baja"]],
    [sectorReader, ["Plantilla", "Información"]],
  ])("offers the row actions by role (%o)", async (actor, items) => {
    render(<SectorsView actor={actor} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: "Acciones de Preformados" }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(items);
  });

  describe("dar de baja", () => {
    it("deactivates an active row, reloads and offers to undo", async () => {
      const update = vi
        .spyOn(api.sectors, "update")
        .mockResolvedValue(rows[0]!);
      await pick(admin, "Preformados", "Dar de baja");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(1, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Preformados se dio de baja.",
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
      // Undoing does not offer to undo again.
      await waitFor(() =>
        expect(toast.success).toHaveBeenLastCalledWith(
          "Preformados se dio de alta.",
          { position: "bottom-right" },
        ),
      );
    });

    it("reactivates an inactive row", async () => {
      const update = vi
        .spyOn(api.sectors, "update")
        .mockResolvedValue(rows[1]!);
      await pick(master, "Terminados Básicos", "Dar de alta");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(2, { isActive: true }),
      );
    });

    it("reports a failure and keeps the list", async () => {
      vi.spyOn(api.sectors, "update").mockRejectedValue(
        new ApiError(403, "Sin permisos."),
      );
      await pick(admin, "Preformados", "Dar de baja");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("Sin permisos.", {
          position: "bottom-right",
        }),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(1);
    });

    it("sends an expired session to the login page", async () => {
      vi.spyOn(api, "logout").mockResolvedValue(undefined);
      vi.spyOn(api.sectors, "update").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      await pick(admin, "Preformados", "Dar de baja");
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(
          expect.stringMatching(/^\/login\?/),
        ),
      );
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe("information", () => {
    const detail = (changes: Partial<SectorDetail> = {}): SectorDetail => ({
      ...rows[0]!,
      createdAt: "2026-12-01T13:05:00.000Z",
      updatedAt: "2026-12-02T18:40:00.000Z",
      creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
      updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
      ...changes,
    });

    async function openInfo(actor: SessionUser) {
      await pick(actor, "Preformados", "Información");
      return within(await screen.findByRole("dialog"));
    }

    it("shows only who created and last edited the row", async () => {
      const get = vi.spyOn(api.sectors, "get").mockResolvedValue(detail());
      const dialog = await openInfo(employee);
      expect(
        dialog.getByRole("heading", { name: "Información del sector" }),
      ).toBeInTheDocument();
      // The initial MASTER has no names: the username is shown instead.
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
      expect(
        dialog.getAllByRole("term").map((term) => term.textContent),
      ).toEqual(["Creado por", "Última modificación"]);
      expect(dialog.queryByText("Activo")).not.toBeInTheDocument();
      expect(
        dialog.getByText("Quién creó Preformados y quién lo modificó por última vez."),
      ).toBeInTheDocument();
      expect(get).toHaveBeenCalledWith(1, expect.any(AbortSignal));

      // The footer button; the corner X is also named "Cerrar".
      await userEvent.click(
        dialog.getByText("Cerrar", { selector: '[data-slot="button"]' }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: "Acciones de Preformados" }),
      ).toHaveFocus();
    });

    it("says when there is no creator or edit on record", async () => {
      vi.spyOn(api.sectors, "get").mockResolvedValue(
        detail({ creator: null, updater: null }),
      );
      const dialog = await openInfo(admin);
      expect(await dialog.findByText("Sin modificaciones")).toBeInTheDocument();
      expect(dialog.getByText(/^Sin registro · /)).toBeInTheDocument();
    });

    it("retries after a failed load", async () => {
      const get = vi
        .spyOn(api.sectors, "get")
        .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."))
        .mockResolvedValue(detail());
      const dialog = await openInfo(admin);
      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "Sin base de datos.",
      );
      await userEvent.click(dialog.getByRole("button", { name: "Reintentar" }));
      expect(await dialog.findByText(/^Ana Pérez · /)).toBeInTheDocument();
      expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
      expect(get).toHaveBeenCalledTimes(2);
    });
  });
});
