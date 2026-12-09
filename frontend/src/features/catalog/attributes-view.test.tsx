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
  Attribute,
  AttributeDetail,
  Page,
  User,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { AttributesView } from "./attributes-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

const admin: User = { id: 2, username: "admin", role: "ADMIN" };
const master: User = { id: 1, username: "lacuna", role: "MASTER" };
const employee: User = { id: 3, username: "employee", role: "EMPLOYEE" };

const attribute = (overrides: Partial<Attribute>): Attribute => ({
  id: 1,
  name: "Densidad aparente",
  unit: "g/cm³",
  block: "PHYSICAL_PROPERTIES",
  valueType: "NUMBER",
  filterable: true,
  isActive: true,
  options: [],
  createdAt: "2026-12-06T12:00:00.000Z",
  updatedAt: "2026-12-06T12:00:00.000Z",
  creator: null,
  updater: null,
  ...overrides,
});
const liga = attribute({
  id: 2,
  name: "Liga",
  unit: null,
  block: "HEADER",
  valueType: "OPTION",
  options: [
    { id: 10, value: "cerámica", position: 1, isActive: true },
    { id: 11, value: "hidráulica", position: 2, isActive: false },
  ],
});
const rows = [liga, attribute({})];
const pageOf = (items: Attribute[], total = items.length): Page<Attribute> => ({
  items,
  total,
  page: 1,
  pageSize: 20,
});

describe("AttributesView", () => {
  let list: MockInstance<typeof api.attributes.list>;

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
    list = vi.spyOn(api.attributes, "list").mockResolvedValue(pageOf(rows));
  });

  async function open(name?: string) {
    render(<AttributesView actor={admin} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", {
        name: name ? `Acciones de ${name}` : "Nuevo atributo",
      }),
    );
    if (name) {
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Editar" }),
      );
    }
    return within(await screen.findByRole("dialog"));
  }

  it("shows block, type, unit and active options", async () => {
    render(<AttributesView actor={admin} />);
    const row = (await screen.findByText("Liga")).closest("tr")!;
    expect(within(row).getByText("Encabezado")).toBeInTheDocument();
    expect(within(row).getByText("Lista de opciones")).toBeInTheDocument();
    expect(within(row).getByText("cerámica")).toBeInTheDocument();
    const density = screen.getByText("Densidad aparente").closest("tr")!;
    expect(within(density).getByText("g/cm³")).toBeInTheDocument();
    expect(within(density).getByText("Propiedades físicas")).toBeInTheDocument();
    expect(screen.getByText("2 atributos")).toBeInTheDocument();
    // Who created it is in "Información", not in a column.
    expect(
      screen.queryByRole("columnheader", { name: "Creado por" }),
    ).not.toBeInTheDocument();
  });

  it("filters by block and type from the first page, and clears", async () => {
    render(<AttributesView actor={admin} />);
    await screen.findByRole("table");
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por bloque" }),
      "Composición química",
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por tipo" }),
      "Numérico",
    );
    expect(list).toHaveBeenLastCalledWith(
      {
        page: 1,
        pageSize: 20,
        search: "",
        isActive: true,
        block: "CHEMICAL_COMPOSITION",
        valueType: "NUMBER",
      },
      expect.any(AbortSignal),
    );
    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(list).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
  });

  it("shows active rows by default and filters by status from the first page", async () => {
    list.mockResolvedValue(pageOf(rows, 45));
    render(<AttributesView actor={admin} />);
    await screen.findByRole("table");
    expect(list).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
    const status = screen.getByRole("combobox", { name: "Filtrar por estado" });
    expect(status).toHaveValue("active");
    expect(
      screen.getByRole("option", { name: "Activos" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Limpiar" }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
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
      expect.objectContaining({ page: 1, isActive: true }),
      expect.any(AbortSignal),
    );
    expect(status).toHaveValue("active");
  });

  it("is read-only for EMPLOYEE", async () => {
    render(<AttributesView actor={employee} />);
    await screen.findByRole("table");
    expect(
      screen.queryByRole("button", { name: "Nuevo atributo" }),
    ).not.toBeInTheDocument();
    // The actions menu only offers the information.
    expect(
      screen.getByRole("button", { name: "Acciones de Liga" }),
    ).toBeInTheDocument();
  });

  describe("dar de baja", () => {
    async function pick(name: string, item: string) {
      render(<AttributesView actor={admin} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: `Acciones de ${name}` }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: item }),
      );
    }

    it("deactivates an active attribute, reloads and offers to undo", async () => {
      const update = vi.spyOn(api.attributes, "update").mockResolvedValue(liga);
      await pick("Liga", "Dar de baja");

      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(2, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "Liga se dio de baja.",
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
        expect(update).toHaveBeenLastCalledWith(2, { isActive: true }),
      );
      // Undoing does not offer to undo again.
      await waitFor(() =>
        expect(toast.success).toHaveBeenLastCalledWith("Liga se dio de alta.", {
          position: "bottom-right",
        }),
      );
    });

    it("reactivates an inactive attribute", async () => {
      list.mockResolvedValue(
        pageOf([liga, attribute({ id: 5, name: "Color", isActive: false })]),
      );
      const update = vi.spyOn(api.attributes, "update").mockResolvedValue(liga);
      await pick("Color", "Dar de alta");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(5, { isActive: true }),
      );
    });

    it("reports a failure and keeps the list", async () => {
      vi.spyOn(api.attributes, "update").mockRejectedValue(
        new ApiError(400, "Agregue al menos una opción activa.", "options"),
      );
      await pick("Liga", "Dar de baja");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Agregue al menos una opción activa.",
          { position: "bottom-right" },
        ),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(1);
    });

    it("sends an expired session to the login page", async () => {
      vi.spyOn(api, "logout").mockResolvedValue(undefined);
      vi.spyOn(api.attributes, "update").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      await pick("Liga", "Dar de baja");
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
    const detail = (changes: Partial<AttributeDetail> = {}): AttributeDetail => ({
      ...liga,
      createdAt: "2026-12-01T13:05:00.000Z",
      updatedAt: "2026-12-02T18:40:00.000Z",
      creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
      updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
      ...changes,
    });

    async function openInfo(actor: User) {
      render(<AttributesView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: "Acciones de Liga" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Información" }),
      );
      return within(await screen.findByRole("dialog"));
    }

    it.each([
      [master, ["Editar", "Información", "Dar de baja"]],
      [admin, ["Editar", "Información", "Dar de baja"]],
      [employee, ["Información"]],
    ])("offers it in the actions menu (%o)", async (actor, items) => {
      render(<AttributesView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: "Acciones de Liga" }),
      );
      const menu = await screen.findByRole("menu");
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(items);
    });

    it("shows only who created and last edited the attribute", async () => {
      const get = vi.spyOn(api.attributes, "get").mockResolvedValue(detail());
      const dialog = await openInfo(employee);
      expect(
        dialog.getByRole("heading", { name: "Información del atributo" }),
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
      // Only the audit entries; the attribute's own data is in the table.
      expect(
        dialog.getAllByRole("term").map((term) => term.textContent),
      ).toEqual(["Creado por", "Última modificación"]);
      expect(dialog.queryByText("Encabezado")).not.toBeInTheDocument();
      expect(dialog.queryByText("Activo")).not.toBeInTheDocument();
      expect(get).toHaveBeenCalledWith(2, expect.any(AbortSignal));

      // The footer button; the corner X is also named "Cerrar".
      await userEvent.click(
        dialog.getByText("Cerrar", { selector: '[data-slot="button"]' }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: "Acciones de Liga" }),
      ).toHaveFocus();
    });

    it("says when there is no creator or edit on record", async () => {
      vi.spyOn(api.attributes, "get").mockResolvedValue(
        detail({ creator: null, updater: null }),
      );
      const dialog = await openInfo(admin);
      expect(await dialog.findByText("Sin modificaciones")).toBeInTheDocument();
      expect(dialog.getByText(/^Sin registro · /)).toBeInTheDocument();
    });

    it("retries after a failed load", async () => {
      const get = vi
        .spyOn(api.attributes, "get")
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

  it("validates before calling the API", async () => {
    const create = vi.spyOn(api.attributes, "create");
    const form = await open();
    expect(form.queryByLabelText("Activo")).not.toBeInTheDocument();
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(await form.findByText("Ingrese el nombre.")).toBeInTheDocument();
    expect(form.getByText("Seleccione un bloque.")).toBeInTheDocument();
    expect(form.getByText("Seleccione un tipo de valor.")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it("creates an option list with its options in order", async () => {
    const create = vi
      .spyOn(api.attributes, "create")
      .mockResolvedValue(attribute({ id: 9 }));
    const form = await open();
    await userEvent.type(form.getByLabelText("Nombre"), " Instalación por ");
    await userEvent.selectOptions(form.getByLabelText("Bloque"), "Encabezado");
    await userEvent.selectOptions(
      form.getByLabelText("Tipo de valor"),
      "Lista de opciones",
    );

    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText("Agregue al menos una opción activa."),
    ).toBeInTheDocument();

    await userEvent.click(form.getByRole("button", { name: "Agregar opción" }));
    expect(form.getByLabelText("Opción 1")).toHaveFocus();
    await userEvent.type(form.getByLabelText("Opción 1"), "colado");
    await userEvent.click(form.getByRole("button", { name: "Agregar opción" }));
    await userEvent.type(form.getByLabelText("Opción 2"), "Colado");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText("Las opciones no pueden repetirse."),
    ).toBeInTheDocument();

    await userEvent.clear(form.getByLabelText("Opción 2"));
    await userEvent.type(form.getByLabelText("Opción 2"), "apisonado");
    await userEvent.click(form.getByRole("button", { name: "Subir apisonado" }));
    await userEvent.click(form.getByLabelText("Filtrable en la búsqueda de productos"));
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        name: "Instalación por",
        unit: "",
        block: "HEADER",
        valueType: "OPTION",
        filterable: true,
        isActive: true,
        options: [
          { value: "apisonado", isActive: true },
          { value: "colado", isActive: true },
        ],
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(toast.success).toHaveBeenCalled();
  });

  it("does not send options for other types", async () => {
    const create = vi
      .spyOn(api.attributes, "create")
      .mockResolvedValue(attribute({ id: 9 }));
    const form = await open();
    await userEvent.type(form.getByLabelText("Nombre"), "Granulometría");
    await userEvent.type(form.getByLabelText("Unidad"), "mm");
    await userEvent.selectOptions(form.getByLabelText("Bloque"), "Propiedades físicas");
    await userEvent.selectOptions(form.getByLabelText("Tipo de valor"), "Numérico");
    expect(
      form.queryByRole("button", { name: "Agregar opción" }),
    ).not.toBeInTheDocument();
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ unit: "mm", valueType: "NUMBER", options: [] }),
      ),
    );
  });

  it("ignores option rows left over after switching to another type", async () => {
    const create = vi
      .spyOn(api.attributes, "create")
      .mockResolvedValue(attribute({ id: 9 }));
    const form = await open();
    await userEvent.type(form.getByLabelText("Nombre"), "Granulometría");
    await userEvent.selectOptions(form.getByLabelText("Bloque"), "Propiedades físicas");
    await userEvent.selectOptions(
      form.getByLabelText("Tipo de valor"),
      "Lista de opciones",
    );
    // An empty row that would fail validation if it were still checked.
    await userEvent.click(form.getByRole("button", { name: "Agregar opción" }));
    await userEvent.selectOptions(form.getByLabelText("Tipo de valor"), "Numérico");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ valueType: "NUMBER", options: [] }),
      ),
    );
  });

  it("asks for the value of an empty option", async () => {
    const create = vi.spyOn(api.attributes, "create");
    const form = await open();
    await userEvent.type(form.getByLabelText("Nombre"), "Liga 2");
    await userEvent.selectOptions(form.getByLabelText("Bloque"), "Encabezado");
    await userEvent.selectOptions(
      form.getByLabelText("Tipo de valor"),
      "Lista de opciones",
    );
    await userEvent.click(form.getByRole("button", { name: "Agregar opción" }));
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(await form.findByText("Ingrese la opción.")).toBeInTheDocument();
    expect(form.getByLabelText("Opción 1")).toBeInvalid();
    expect(create).not.toHaveBeenCalled();
  });

  it("edits options without deleting existing ones, and locks the type", async () => {
    const update = vi.spyOn(api.attributes, "update").mockResolvedValue(liga);
    const form = await open("Liga");
    expect(form.getByLabelText("Tipo de valor")).toBeDisabled();
    expect(form.getByLabelText("Opción 1")).toHaveValue("cerámica");
    // Existing options can only be deactivated.
    expect(
      form.queryByRole("button", { name: "Quitar cerámica" }),
    ).not.toBeInTheDocument();
    const second = form.getAllByLabelText("Activa")[1]!;
    expect(second).not.toBeChecked();
    await userEvent.click(second);
    await userEvent.click(form.getByRole("button", { name: "Agregar opción" }));
    await userEvent.type(form.getByLabelText("Opción 3"), "química");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(2, {
        options: [
          { id: 10, value: "cerámica", isActive: true },
          { id: 11, value: "hidráulica", isActive: true },
          { value: "química", isActive: true },
        ],
      }),
    );
  });

  it("does not call the API without changes", async () => {
    const update = vi.spyOn(api.attributes, "update");
    const form = await open("Liga");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(update).not.toHaveBeenCalled();
  });

  it("attaches API errors to their fields", async () => {
    vi.spyOn(api.attributes, "update")
      .mockRejectedValueOnce(
        new ApiError(409, "Ya existe un atributo con ese nombre.", "name"),
      )
      .mockRejectedValueOnce(
        new ApiError(400, "Las opciones no pueden repetirse.", "options"),
      );
    const form = await open("Liga");
    await userEvent.clear(form.getByLabelText("Nombre"));
    await userEvent.type(form.getByLabelText("Nombre"), "Cocido a");
    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText("Ya existe un atributo con ese nombre."),
    ).toBeInTheDocument();
    expect(form.getByLabelText("Nombre")).toHaveFocus();

    await userEvent.click(form.getByRole("button", { name: "Guardar" }));
    expect(
      await form.findByText("Las opciones no pueden repetirse."),
    ).toBeInTheDocument();
  });
});
