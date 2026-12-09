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
  Category,
  CategoryDetail,
  Page,
  Sector,
  User,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { CategoriesView } from "./categories-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

const master: User = { id: 1, username: "lacuna", role: "MASTER" };
const admin: User = { id: 2, username: "admin", role: "ADMIN" };
const employee: User = { id: 3, username: "employee", role: "EMPLOYEE" };

const audit = {
  isActive: true,
  createdAt: "2026-12-04T12:00:00.000Z",
  updatedAt: "2026-12-04T12:00:00.000Z",
  creator: null,
  updater: null,
};
const preformados: Sector = { id: 1, name: "Preformados", ...audit };
const monoliticos: Sector = { id: 3, name: "Terminados Monolíticos", ...audit };
const fibras: Sector = { ...audit, id: 5, name: "Terminados Fibras", isActive: false };

const category = (id: number, name: string, sector: Sector): Category => ({
  id,
  name,
  sector: { id: sector.id, name: sector.name },
  ...audit,
});
const rows = [
  category(1, "Aislantes", monoliticos),
  category(2, "Aislantes", preformados),
];
const pageOf = <T,>(items: T[], total = items.length): Page<T> => ({
  items,
  total,
  page: 1,
  pageSize: 20,
});

describe("CategoriesView", () => {
  let list: MockInstance<typeof api.categories.list>;

  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [router.replace, toast.success, toast.info]) {
      mock.mockReset();
    }
    list = vi.spyOn(api.categories, "list").mockResolvedValue(pageOf(rows));
    vi.spyOn(api.sectors, "list").mockResolvedValue(
      pageOf([preformados, monoliticos, fibras]),
    );
  });

  async function open(label?: string) {
    render(<CategoriesView actor={master} />);
    await screen.findByRole("table");
    // The sector options load in parallel.
    await screen.findByRole("option", { name: "Preformados" });
    await userEvent.click(
      screen.getByRole("button", {
        name: label ? `Acciones de ${label}` : "Nueva categoría",
      }),
    );
    if (label) {
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Editar" }),
      );
    }
    return within(await screen.findByRole("dialog"));
  }

  it("shows the sector of each category and tells same names apart", async () => {
    render(<CategoriesView actor={master} />);
    const row = (
      await screen.findByText("Terminados Monolíticos", { selector: "td" })
    ).closest("tr")!;
    expect(within(row).getByText("Aislantes")).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button", { name: /^Acciones de/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Acciones de Aislantes (Terminados Monolíticos)",
      "Acciones de Aislantes (Preformados)",
    ]);
    expect(screen.getByText("2 categorías")).toBeInTheDocument();
  });

  it("filters by sector from the first page, and clears", async () => {
    list.mockResolvedValue(pageOf(rows, 45));
    render(<CategoriesView actor={master} />);
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();

    const filter = screen.getByRole("combobox", { name: "Filtrar por sector" });
    await screen.findByRole("option", { name: "Terminados Monolíticos" });
    await userEvent.selectOptions(filter, "Terminados Monolíticos");
    expect(list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true, sectorId: 3 },
      expect.any(AbortSignal),
    );

    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
    expect(filter).toHaveValue("");
    expect(
      screen.getByRole("searchbox", { name: "Buscar categorías" }),
    ).toHaveFocus();
  });

  it("shows active rows by default and filters by status from the first page", async () => {
    list.mockResolvedValue(pageOf(rows, 45));
    render(<CategoriesView actor={master} />);
    await screen.findByRole("table");
    expect(list).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
    const status = screen.getByRole("combobox", { name: "Filtrar por estado" });
    expect(status).toHaveValue("active");
    expect(
      screen.getByRole("option", { name: "Activas" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Limpiar" }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
    await userEvent.selectOptions(status, "Inactivas");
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
      expect.objectContaining({ page: 1, isActive: true }),
      expect.any(AbortSignal),
    );
    expect(status).toHaveValue("active");
  });

  it("reports no results for the applied filters", async () => {
    list.mockResolvedValue(pageOf([]));
    render(<CategoriesView actor={master} />);
    expect(await screen.findByText("Aún no hay categorías.")).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Buscar categorías" }),
      "zzz",
    );
    expect(
      await screen.findByText(
        "No se encontraron categorías con los filtros aplicados.",
      ),
    ).toBeInTheDocument();
  });

  it("is read-only for EMPLOYEE", async () => {
    render(<CategoriesView actor={employee} />);
    await screen.findByRole("table");
    expect(
      screen.queryByRole("button", { name: "Nueva categoría" }),
    ).not.toBeInTheDocument();
    // The actions menu only offers the information.
    expect(
      screen.getAllByRole("button", { name: /^Acciones de/ }),
    ).toHaveLength(2);
  });

  it("requires a sector and creates the category in it", async () => {
    const create = vi
      .spyOn(api.categories, "create")
      .mockResolvedValue(category(9, "Grafitados", monoliticos));
    const form = await open();
    expect(form.getByLabelText("Sector")).toHaveValue("");
    expect(
      form.getByRole("option", { name: "Terminados Fibras (inactivo)" }),
    ).toBeInTheDocument();
    await userEvent.type(form.getByLabelText("Nombre"), " Grafitados ");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(await form.findByText("Seleccione un sector.")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await userEvent.selectOptions(
      form.getByLabelText("Sector"),
      "Terminados Monolíticos",
    );
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(create).toHaveBeenCalledWith({
      name: "Grafitados",
      isActive: true,
      sectorId: 3,
    });
  });

  it.each([
    ["name", "Nombre", "Ya existe una categoría con ese nombre en el sector."],
    ["sectorId", "Sector", "El sector seleccionado no existe."],
  ])("attaches an error on %s to its field", async (field, label, message) => {
    vi.spyOn(api.categories, "create").mockRejectedValue(
      new ApiError(field === "name" ? 409 : 400, message, field),
    );
    const form = await open();
    await userEvent.selectOptions(form.getByLabelText("Sector"), "Preformados");
    await userEvent.type(form.getByLabelText("Nombre"), "Aislantes");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(form.getByLabelText(label)).toBeInvalid();
  });

  it("moves a category to another sector, sending only that change", async () => {
    const update = vi
      .spyOn(api.categories, "update")
      .mockResolvedValue(category(2, "Aislantes", monoliticos));
    const form = await open("Aislantes (Preformados)");
    expect(form.getByLabelText("Sector")).toHaveValue("1");
    await userEvent.selectOptions(
      form.getByLabelText("Sector"),
      "Terminados Monolíticos",
    );
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(2, { sectorId: 3 }),
    );
    expect(toast.success).toHaveBeenCalled();
  });

  it("shows the sector select only with its options, and always the current sector", async () => {
    let resolveSectors!: (page: Page<Sector>) => void;
    vi.spyOn(api.sectors, "list").mockReturnValue(
      new Promise((resolve) => {
        resolveSectors = resolve;
      }),
    );
    const update = vi
      .spyOn(api.categories, "update")
      .mockResolvedValue(category(1, "Aislantes Plus", monoliticos));
    render(<CategoriesView actor={master} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", {
        name: "Acciones de Aislantes (Terminados Monolíticos)",
      }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByLabelText("Sector")).toBeDisabled();
    expect(form.getByLabelText("Sector")).toHaveDisplayValue("Cargando sectores…");

    // The category's sector is missing from the loaded page.
    resolveSectors(pageOf([preformados, fibras]));
    await waitFor(() => expect(form.getByLabelText("Sector")).toBeEnabled());
    expect(form.getByLabelText("Sector")).toHaveValue("3");
    expect(form.getByLabelText("Sector")).toHaveDisplayValue(
      "Terminados Monolíticos",
    );

    await userEvent.type(form.getByLabelText("Nombre"), " Plus");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(1, { name: "Aislantes Plus" }),
    );
  });

  it("reports a failure to load the sectors and retries", async () => {
    const sectorList = vi
      .spyOn(api.sectors, "list")
      .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."))
      .mockResolvedValue(pageOf([preformados, monoliticos]));
    render(<CategoriesView actor={master} />);
    const filter = screen.getByRole("combobox", { name: "Filtrar por sector" });
    const retryFilter = await screen.findByRole("button", {
      name: "Reintentar sectores",
    });
    expect(filter).toBeDisabled();
    expect(filter).toHaveDisplayValue("Sectores no disponibles");

    await userEvent.click(screen.getByRole("button", { name: "Nueva categoría" }));
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByRole("alert")).toHaveTextContent("Sin base de datos.");
    expect(form.getByLabelText("Sector")).toBeDisabled();

    await userEvent.click(form.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(form.getByLabelText("Sector")).toBeEnabled());
    expect(form.queryByRole("alert")).not.toBeInTheDocument();
    expect(filter).toBeEnabled();
    expect(retryFilter).not.toBeInTheDocument();
    expect(sectorList).toHaveBeenCalledTimes(2);
  });
});

const statusRows = [
  category(1, "Aislantes", monoliticos),
  { ...category(4, "Ladrillos", preformados), isActive: false },
];

describe("CategoriesView status and information", () => {
  let list: MockInstance<typeof api.categories.list>;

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
    list = vi.spyOn(api.categories, "list").mockResolvedValue(pageOf(statusRows));
    vi.spyOn(api.sectors, "list").mockResolvedValue(
      pageOf([preformados, monoliticos, fibras]),
    );
  });

  async function pick(actor: User, name: string, item: string) {
    render(<CategoriesView actor={actor} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: `Acciones de ${name}` }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: item }));
  }

  it.each([
    [master, ["Editar","Información","Dar de baja"]],
    [admin, ["Editar","Información","Dar de baja"]],
    [employee, ["Información"]],
  ])("offers the row actions by role (%o)", async (actor, items) => {
    render(<CategoriesView actor={actor} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: "Acciones de Aislantes (Terminados Monolíticos)" }),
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
        .spyOn(api.categories, "update")
        .mockResolvedValue(statusRows[0]!);
      await pick(admin, "Aislantes (Terminados Monolíticos)", "Dar de baja");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(1, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Aislantes (Terminados Monolíticos) se dio de baja.",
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
          "Aislantes (Terminados Monolíticos) se dio de alta.",
          { position: "bottom-right" },
        ),
      );
    });

    it("reactivates an inactive row", async () => {
      const update = vi
        .spyOn(api.categories, "update")
        .mockResolvedValue(statusRows[1]!);
      await pick(master, "Ladrillos (Preformados)", "Dar de alta");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(4, { isActive: true }),
      );
    });

    it("reports a failure and keeps the list", async () => {
      vi.spyOn(api.categories, "update").mockRejectedValue(
        new ApiError(403, "Sin permisos."),
      );
      await pick(admin, "Aislantes (Terminados Monolíticos)", "Dar de baja");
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
      vi.spyOn(api.categories, "update").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      await pick(admin, "Aislantes (Terminados Monolíticos)", "Dar de baja");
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
    const detail = (changes: Partial<CategoryDetail> = {}): CategoryDetail => ({
      ...statusRows[0]!,
      createdAt: "2026-12-01T13:05:00.000Z",
      updatedAt: "2026-12-02T18:40:00.000Z",
      creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
      updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
      ...changes,
    });

    async function openInfo(actor: User) {
      await pick(actor, "Aislantes (Terminados Monolíticos)", "Información");
      return within(await screen.findByRole("dialog"));
    }

    it("shows only who created and last edited the row", async () => {
      const get = vi.spyOn(api.categories, "get").mockResolvedValue(detail());
      const dialog = await openInfo(employee);
      expect(
        dialog.getByRole("heading", { name: "Información de la categoría" }),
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
        dialog.getByText("Quién creó Aislantes y quién la modificó por última vez."),
      ).toBeInTheDocument();
      // The sector is in the table, not in the dialog.
      expect(dialog.queryByText("Terminados Monolíticos")).not.toBeInTheDocument();
      expect(get).toHaveBeenCalledWith(1, expect.any(AbortSignal));

      // The footer button; the corner X is also named "Cerrar".
      await userEvent.click(
        dialog.getByText("Cerrar", { selector: '[data-slot="button"]' }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: "Acciones de Aislantes (Terminados Monolíticos)" }),
      ).toHaveFocus();
    });

    it("says when there is no creator or edit on record", async () => {
      vi.spyOn(api.categories, "get").mockResolvedValue(
        detail({ creator: null, updater: null }),
      );
      const dialog = await openInfo(admin);
      expect(await dialog.findByText("Sin modificaciones")).toBeInTheDocument();
      expect(dialog.getByText(/^Sin registro · /)).toBeInTheDocument();
    });

    it("retries after a failed load", async () => {
      const get = vi
        .spyOn(api.categories, "get")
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
