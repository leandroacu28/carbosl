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
  TagDetail,
  TagDimension,
  TagRow,
  User,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { TagsView } from "./tags-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

const master: User = { id: 1, username: "lacuna", role: "MASTER" };
const employee: User = { id: 3, username: "employee", role: "EMPLOYEE" };

const audit = {
  isActive: true,
  createdAt: "2026-12-08T12:00:00.000Z",
  updatedAt: "2026-12-08T12:00:00.000Z",
  creator: null,
  updater: null,
};
const dimension = (
  id: number,
  name: string,
  isActive = true,
): TagDimension => ({ ...audit, id, name, position: id, isActive, tags: [] });
const industria = dimension(1, "Industria");
const atmosfera = dimension(3, "Atmósfera");
const exigencias = dimension(5, "Exigencias", false);

const row = (
  id: number,
  name: string,
  { id: dimensionId, name: dimensionName, position, isActive }: TagDimension,
  active = true,
): TagRow => ({
  ...audit,
  id,
  name,
  position: 1,
  isActive: active,
  dimension: { id: dimensionId, name: dimensionName, position, isActive },
});
const rows = [
  {
    ...row(1, "Siderurgia", industria),
    creator: { id: 2, username: "aperez", firstName: "Ana", lastName: "Pérez" },
  },
  row(20, "Reductora", atmosfera),
  row(21, "Oxidante", atmosfera, false),
];
const pageOf = <T,>(items: T[], total = items.length): Page<T> => ({
  items,
  total,
  page: 1,
  pageSize: 20,
});

describe("TagsView", () => {
  let list: MockInstance<typeof api.tags.listRows>;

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
    list = vi.spyOn(api.tags, "listRows").mockResolvedValue(pageOf(rows));
    vi.spyOn(api.tags, "list").mockResolvedValue([
      industria,
      atmosfera,
      exigencias,
    ]);
  });

  async function open(label?: string) {
    render(<TagsView actor={master} />);
    await screen.findByRole("table");
    // The dimension options load in parallel.
    await screen.findByRole("option", { name: "Industria" });
    await userEvent.click(
      screen.getByRole("button", {
        name: label ? `Acciones de ${label}` : "Nueva etiqueta",
      }),
    );
    if (label) {
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Editar" }),
      );
    }
    return within(await screen.findByRole("dialog"));
  }

  describe("dar de baja", () => {
    async function pick(label: string, item: string) {
      render(<TagsView actor={master} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: `Acciones de ${label}` }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: item }),
      );
    }

    it("deactivates an active tag, reloads and offers to undo", async () => {
      const update = vi
        .spyOn(api.tags, "update")
        .mockResolvedValue(rows[0]);
      await pick("Siderurgia (Industria)", "Dar de baja");

      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(1, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Siderurgia se dio de baja.",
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
          "Siderurgia se dio de alta.",
          { position: "bottom-right" },
        ),
      );
    });

    it("reactivates an inactive tag", async () => {
      const update = vi
        .spyOn(api.tags, "update")
        .mockResolvedValue(rows[2]);
      await pick("Oxidante (Atmósfera)", "Dar de alta");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(21, { isActive: true }),
      );
    });

    it("reports a failure and keeps the list", async () => {
      vi.spyOn(api.tags, "update").mockRejectedValue(
        new ApiError(400, "La dimensión está inactiva."),
      );
      await pick("Oxidante (Atmósfera)", "Dar de alta");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "La dimensión está inactiva.",
          { position: "bottom-right" },
        ),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(1);
    });
  });

  it("lists every tag with its dimension and status in one table", async () => {
    render(<TagsView actor={master} />);
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual([
      "N.º",
      "Etiqueta",
      "Dimensión",
      "Estado",
      "Creado por",
      "Acciones",
    ]);
    // The creator's full name, not the username.
    const siderurgia = within(table).getByText("Siderurgia").closest("tr")!;
    expect(within(siderurgia).getByText("Ana Pérez")).toBeInTheDocument();
    const oxidante = within(table).getByText("Oxidante").closest("tr")!;
    expect(within(oxidante).getByText("Atmósfera")).toBeInTheDocument();
    expect(within(oxidante).getByText("Inactivo")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Acciones de Reductora (Atmósfera)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("3 etiquetas")).toBeInTheDocument();
  });

  it("numbers the rows across pages", async () => {
    list.mockImplementation(({ page }) =>
      Promise.resolve({ items: rows, total: 45, page, pageSize: 20 }),
    );
    render(<TagsView actor={master} />);
    const table = await screen.findByRole("table");
    const numbers = () =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map(
          (tableRow) => within(tableRow).getAllByRole("cell")[0]!.textContent,
        );
    expect(numbers()).toEqual(["1", "2", "3"]);
    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
    await waitFor(() => expect(numbers()).toEqual(["21", "22", "23"]));
  });

  it("sorts on the server from the N.º and Dimensión headers", async () => {
    list.mockImplementation(({ page }) =>
      Promise.resolve({ items: rows, total: 45, page, pageSize: 20 }),
    );
    render(<TagsView actor={master} />);
    await screen.findByRole("table");
    const header = (name: string) =>
      screen.getByRole("columnheader", { name });
    const lastParams = () => list.mock.lastCall![0];
    expect(header("N.º")).toHaveAttribute("aria-sort", "ascending");
    expect(header("Dimensión")).toHaveAttribute("aria-sort", "none");
    expect(header("Etiqueta")).not.toHaveAttribute("aria-sort");
    expect(lastParams()).toMatchObject({ sortBy: "order", sortDir: "asc" });

    // Sorting goes back to the first page.
    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dimensión" }));
    await waitFor(() =>
      expect(lastParams()).toMatchObject({
        page: 1,
        sortBy: "dimension",
        sortDir: "asc",
      }),
    );
    expect(header("Dimensión")).toHaveAttribute("aria-sort", "ascending");
    expect(header("N.º")).toHaveAttribute("aria-sort", "none");

    await userEvent.click(screen.getByRole("button", { name: "Dimensión" }));
    await waitFor(() =>
      expect(lastParams()).toMatchObject({
        sortBy: "dimension",
        sortDir: "desc",
      }),
    );
    expect(header("Dimensión")).toHaveAttribute("aria-sort", "descending");

    // Another header starts ascending, then toggles.
    await userEvent.click(screen.getByRole("button", { name: "N.º" }));
    await waitFor(() =>
      expect(lastParams()).toMatchObject({ sortBy: "order", sortDir: "asc" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "N.º" }));
    await waitFor(() =>
      expect(lastParams()).toMatchObject({ sortBy: "order", sortDir: "desc" }),
    );
    expect(header("N.º")).toHaveAttribute("aria-sort", "descending");

    // Clearing the filters keeps the order.
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por estado" }),
      "",
    );
    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    await waitFor(() =>
      expect(lastParams()).toMatchObject({
        isActive: true,
        sortBy: "order",
        sortDir: "desc",
      }),
    );
  });

  it("filters by dimension and status from the first page, and clears", async () => {
    list.mockResolvedValue(pageOf(rows, 45));
    render(<TagsView actor={master} />);
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();

    await screen.findByRole("option", { name: "Exigencias (inactiva)" });
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por dimensión" }),
      "Atmósfera",
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por estado" }),
      "Inactivas",
    );
    expect(list).toHaveBeenLastCalledWith(
      {
        page: 1,
        pageSize: 20,
        search: "",
        dimensionId: 3,
        isActive: false,
        sortBy: "order",
        sortDir: "asc",
      },
      expect.any(AbortSignal),
    );

    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(list).toHaveBeenLastCalledWith(
      {
        page: 1,
        pageSize: 20,
        search: "",
        isActive: true,
        sortBy: "order",
        sortDir: "asc",
      },
      expect.any(AbortSignal),
    );
    expect(
      screen.getByRole("combobox", { name: "Filtrar por estado" }),
    ).toHaveValue("active");
    expect(
      screen.getByRole("searchbox", { name: "Buscar etiquetas" }),
    ).toHaveFocus();
  });

  it("asks the server for the first page of active tags by default", async () => {
    render(<TagsView actor={master} />);
    await screen.findByRole("table");
    expect(list).toHaveBeenCalledWith(
      {
        page: 1,
        pageSize: 20,
        search: "",
        isActive: true,
        sortBy: "order",
        sortDir: "asc",
      },
      expect.any(AbortSignal),
    );
    expect(
      screen.getByRole("combobox", { name: "Filtrar por estado" }),
    ).toHaveValue("active");
    expect(
      screen.queryByRole("button", { name: "Limpiar" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only for EMPLOYEE", async () => {
    render(<TagsView actor={employee} />);
    await screen.findByRole("table");
    expect(
      screen.queryByRole("button", { name: "Nueva etiqueta" }),
    ).not.toBeInTheDocument();
    // The actions menu only offers the information.
    expect(
      screen.getByRole("button", { name: "Acciones de Siderurgia (Industria)" }),
    ).toBeInTheDocument();
  });

  describe("information", () => {
    const detail = (changes: Partial<TagDetail> = {}): TagDetail => ({
      ...row(20, "Reductora", atmosfera),
      createdAt: "2026-12-01T13:05:00.000Z",
      updatedAt: "2026-12-02T18:40:00.000Z",
      creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
      updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
      ...changes,
    });

    async function openInfo(actor: User) {
      render(<TagsView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", {
          name: "Acciones de Reductora (Atmósfera)",
        }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Información" }),
      );
      return within(await screen.findByRole("dialog"));
    }

    it.each([
      [master, ["Editar", "Información", "Dar de baja"]],
      [employee, ["Información"]],
    ])("offers it in the actions menu (%o)", async (actor, items) => {
      render(<TagsView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", {
          name: "Acciones de Reductora (Atmósfera)",
        }),
      );
      const menu = await screen.findByRole("menu");
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(items);
    });

    it("shows who created and last edited the tag", async () => {
      const get = vi.spyOn(api.tags, "get").mockResolvedValue(detail());
      const dialog = await openInfo(employee);
      expect(
        dialog.getByRole("heading", { name: "Información de la etiqueta" }),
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
      expect(formatDateTime("2026-12-01T13:05:00.000Z")).toBe(
        "01/12/2026, 10:05",
      );
      // Only the audit entries; the tag's own data is in the table.
      expect(
        dialog.getAllByRole("term").map((term) => term.textContent),
      ).toEqual(["Creado por", "Última modificación"]);
      expect(dialog.queryByText("Atmósfera")).not.toBeInTheDocument();
      expect(dialog.queryByText("Activo")).not.toBeInTheDocument();
      expect(get).toHaveBeenCalledWith(20, expect.any(AbortSignal));

      // The footer button; the corner X is also named "Cerrar".
      await userEvent.click(
        dialog.getByText("Cerrar", { selector: '[data-slot="button"]' }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", {
          name: "Acciones de Reductora (Atmósfera)",
        }),
      ).toHaveFocus();
    });

    it("says when the tag was never edited", async () => {
      vi.spyOn(api.tags, "get").mockResolvedValue(detail({ updater: null }));
      const dialog = await openInfo(master);
      expect(await dialog.findByText("Sin modificaciones")).toBeInTheDocument();
    });

    it("retries after a failed load", async () => {
      const get = vi
        .spyOn(api.tags, "get")
        .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."))
        .mockResolvedValue(detail());
      const dialog = await openInfo(master);
      expect(await dialog.findByRole("alert")).toHaveTextContent(
        "Sin base de datos.",
      );
      await userEvent.click(dialog.getByRole("button", { name: "Reintentar" }));
      expect(
        await dialog.findByText(/^Ana Pérez · /),
      ).toBeInTheDocument();
      expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
      expect(get).toHaveBeenCalledTimes(2);
    });
  });

  it("creates a tag in an existing dimension picked from the list", async () => {
    const create = vi
      .spyOn(api.tags, "create")
      .mockResolvedValue(row(9, "Vidrio", industria));
    const form = await open();
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    await userEvent.type(dimensionInput, "indu");
    const options = within(screen.getByRole("listbox", { name: "Dimensiones" }));
    expect(
      options.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Industria", "Crear dimensión “indu”"]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(dimensionInput).toHaveValue("Industria");
    expect(dimensionInput).toHaveAttribute("aria-expanded", "false");

    await userEvent.type(form.getByLabelText("Nombre"), " Vidrio ");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(create).toHaveBeenCalledWith({
      name: "Vidrio",
      isActive: true,
      dimensionId: 1,
    });
    expect(toast.success).toHaveBeenCalledWith("Etiqueta creada correctamente.");
  });

  it("matches a typed dimension ignoring case and accents", async () => {
    const create = vi
      .spyOn(api.tags, "create")
      .mockResolvedValue(row(9, "Neutra", atmosfera));
    const form = await open();
    await userEvent.type(
      form.getByRole("combobox", { name: "Dimensión" }),
      "ATMOSFERA",
    );
    expect(
      screen.queryByRole("option", { name: /Crear dimensión/ }),
    ).not.toBeInTheDocument();
    await userEvent.type(form.getByLabelText("Nombre"), "Neutra");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        name: "Neutra",
        isActive: true,
        dimensionId: 3,
      }),
    );
  });

  it("creates a new dimension along with the tag", async () => {
    const create = vi
      .spyOn(api.tags, "create")
      .mockResolvedValue(row(9, "Vidrio", dimension(6, "Rubro")));
    const form = await open();
    await userEvent.type(form.getByRole("combobox", { name: "Dimensión" }), "Rubro");
    await userEvent.click(
      screen.getByRole("option", { name: "Crear dimensión “Rubro”" }),
    );
    await userEvent.type(form.getByLabelText("Nombre"), "Vidrio");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        name: "Vidrio",
        isActive: true,
        dimensionName: "Rubro",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Etiqueta y dimensión creadas correctamente.",
    );
    // The new dimension shows up in the filter.
    await waitFor(() => expect(api.tags.list).toHaveBeenCalledTimes(2));
  });

  it("requires the dimension and the name", async () => {
    const create = vi.spyOn(api.tags, "create");
    const form = await open();
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText("Elija o escriba una dimensión."),
    ).toBeInTheDocument();
    expect(form.getByText("Ingrese el nombre.")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it("moves a tag to another dimension, sending only that change", async () => {
    const update = vi
      .spyOn(api.tags, "update")
      .mockResolvedValue(row(20, "Reductora", industria));
    const form = await open("Reductora (Atmósfera)");
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    expect(dimensionInput).toHaveValue("Atmósfera");
    await userEvent.clear(dimensionInput);
    await userEvent.type(dimensionInput, "Industria");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(20, { dimensionId: 1 }),
    );
  });

  it("edits name and status without moving the tag", async () => {
    const update = vi
      .spyOn(api.tags, "update")
      .mockResolvedValue(row(21, "Oxidante fuerte", atmosfera));
    const form = await open("Oxidante (Atmósfera)");
    expect(form.getByLabelText("Activa")).not.toBeChecked();
    await userEvent.type(form.getByLabelText("Nombre"), " fuerte");
    await userEvent.click(form.getByLabelText("Activa"));
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(21, {
        name: "Oxidante fuerte",
        isActive: true,
      }),
    );
  });

  it("closes without saving when nothing changed", async () => {
    const update = vi.spyOn(api.tags, "update");
    const form = await open("Siderurgia (Industria)");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(update).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith("No hay cambios para guardar.");
  });

  it.each([
    ["name", "Nombre", "Ya existe una etiqueta con ese nombre en la dimensión."],
    ["dimensionName", "Dimensión", "Ya existe una dimensión con ese nombre."],
    ["dimensionId", "Dimensión", "La dimensión seleccionada no existe."],
  ])("attaches an error on %s to its field", async (field, label, message) => {
    vi.spyOn(api.tags, "create").mockRejectedValue(
      new ApiError(field === "dimensionId" ? 400 : 409, message, field),
    );
    const form = await open();
    await userEvent.type(form.getByRole("combobox", { name: "Dimensión" }), "Rubro");
    await userEvent.type(form.getByLabelText("Nombre"), "Vidrio");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(form.getByLabelText(label)).toBeInvalid();
  });

  it("keeps the dialog open when Escape closes the dimension list", async () => {
    const form = await open();
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    await userEvent.type(dimensionInput, "a");
    expect(dimensionInput).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Escape}");
    expect(dimensionInput).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("cannot save while the dimensions are missing, and retries", async () => {
    const dimensionList = vi
      .spyOn(api.tags, "list")
      .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."))
      .mockResolvedValue([industria]);
    render(<TagsView actor={master} />);
    await screen.findByRole("button", { name: "Reintentar dimensiones" });
    await userEvent.click(screen.getByRole("button", { name: "Nueva etiqueta" }));
    const form = within(await screen.findByRole("dialog"));
    expect(form.getByRole("alert")).toHaveTextContent("Sin base de datos.");
    expect(form.getByRole("combobox", { name: "Dimensión" })).toBeDisabled();
    expect(form.getByRole("button", { name: "Guardar" })).toBeDisabled();

    await userEvent.click(form.getByRole("button", { name: "Reintentar" }));
    await waitFor(() =>
      expect(form.getByRole("combobox", { name: "Dimensión" })).toBeEnabled(),
    );
    expect(form.getByRole("button", { name: "Guardar" })).toBeEnabled();
    expect(dimensionList).toHaveBeenCalledTimes(2);
  });

  it("reloads the dimensions when someone else created the same one", async () => {
    const rubro = dimension(6, "Rubro");
    const dimensionList = vi
      .spyOn(api.tags, "list")
      .mockResolvedValueOnce([industria, atmosfera])
      .mockResolvedValue([industria, atmosfera, rubro]);
    const create = vi
      .spyOn(api.tags, "create")
      .mockRejectedValueOnce(
        new ApiError(
          409,
          "Ya existe una dimensión con ese nombre.",
          "dimensionName",
        ),
      )
      .mockResolvedValue(row(9, "Vidrio", rubro));
    const form = await open();
    await userEvent.type(form.getByRole("combobox", { name: "Dimensión" }), "rubro");
    await userEvent.type(form.getByLabelText("Nombre"), "Vidrio");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText("Ya existe una dimensión con ese nombre."),
    ).toBeInTheDocument();
    await waitFor(() => expect(dimensionList).toHaveBeenCalledTimes(2));

    // The next save uses the dimension that now exists.
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(create).toHaveBeenLastCalledWith({
        name: "Vidrio",
        isActive: true,
        dimensionId: 6,
      }),
    );
  });

  it("shows a tag that moved meanwhile as a general error", async () => {
    vi.spyOn(api.tags, "update").mockRejectedValue(
      new ApiError(
        409,
        "La etiqueta fue modificada por otra persona. Actualice la página e inténtelo nuevamente.",
      ),
    );
    const form = await open("Reductora (Atmósfera)");
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    await userEvent.clear(dimensionInput);
    await userEvent.type(dimensionInput, "Industria");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(await form.findByRole("alert")).toHaveTextContent(
      "La etiqueta fue modificada por otra persona.",
    );
    expect(dimensionInput).toBeValid();
  });

  it("shows inactive dimensions but does not let them be chosen", async () => {
    const create = vi.spyOn(api.tags, "create");
    const form = await open();
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    await userEvent.type(dimensionInput, "exig");
    const inactive = screen.getByRole("option", {
      name: "Exigencias (inactiva)",
    });
    expect(inactive).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(inactive);
    expect(dimensionInput).toHaveValue("exig");
    // The keyboard skips it too: the first choosable item is "Crear".
    await userEvent.keyboard("{ArrowDown}");
    expect(dimensionInput).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Crear dimensión “exig”" }).id,
    );

    // Typing its exact name is refused before anything is sent.
    await userEvent.clear(dimensionInput);
    await userEvent.type(dimensionInput, "Exigencias");
    await userEvent.type(form.getByLabelText("Nombre"), "Vidrio");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText(
        "La dimensión seleccionada está inactiva. Elija una dimensión activa.",
      ),
    ).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it("keeps the tag's own inactive dimension selectable", async () => {
    list.mockResolvedValue(pageOf([row(30, "Abrasión", exigencias)]));
    const update = vi
      .spyOn(api.tags, "update")
      .mockResolvedValue(row(30, "Abrasión alta", exigencias));
    const form = await open("Abrasión (Exigencias)");
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    await userEvent.click(dimensionInput);
    expect(
      screen.getByRole("option", { name: "Exigencias (inactiva)" }),
    ).not.toHaveAttribute("aria-disabled");
    await userEvent.type(form.getByLabelText("Nombre"), " alta");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(30, { name: "Abrasión alta" }),
    );
  });

  it("moves with Home and End, and Tab commits the highlighted option", async () => {
    const form = await open();
    const dimensionInput = form.getByRole("combobox", { name: "Dimensión" });
    await userEvent.type(dimensionInput, "e");
    const idOf = (name: string) => screen.getByRole("option", { name }).id;
    await userEvent.keyboard("{ArrowDown}{End}");
    expect(dimensionInput).toHaveAttribute(
      "aria-activedescendant",
      idOf("Crear dimensión “e”"),
    );
    await userEvent.keyboard("{Home}");
    expect(dimensionInput).toHaveAttribute(
      "aria-activedescendant",
      idOf("Atmósfera"),
    );
    await userEvent.tab();
    expect(dimensionInput).toHaveValue("Atmósfera");
    expect(dimensionInput).toHaveAttribute("aria-expanded", "false");
    expect(form.getByLabelText("Nombre")).toHaveFocus();
  });
});
