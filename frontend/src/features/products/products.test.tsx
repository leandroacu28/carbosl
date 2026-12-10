import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { dimensionTone } from "@/features/catalog/dimension-tone";
import { api, ApiError } from "@/lib/api/client";
import type {
  Attribute,
  Category,
  Page,
  PermissionMap,
  Product,
  ProductDetail,
  Revision,
  Sector,
  SectorTemplate,
  SheetValue,
  TagDimension,
  TemplateRow,
  SessionUser,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { admin, employee, master, sessionUser } from "@/test/session-users";

/** An EMPLOYEE whose profile only changes products. */
const productEditor = sessionUser(
  { id: 4, username: "editor", role: "EMPLOYEE" },
  { PRODUCTS: "FULL" },
);
/** Changes every section but products, which it only reads. */
const productReader = sessionUser(
  { id: 5, username: "reader", role: "EMPLOYEE" },
  { SECTORS: "FULL", CATEGORIES: "FULL", TAGS: "FULL", USERS: "FULL" },
);
import { buildValues, SheetEditor } from "./sheet-editor";
import { ProductsView } from "./products-view";
import { SheetContent } from "./sheet-content";
import { SheetView } from "./sheet-view";
import { today } from "./sheet-format";
import { TagFilter } from "./tag-filter";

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


const audit = {
  isActive: true,
  createdAt: "2026-12-07T12:00:00.000Z",
  updatedAt: "2026-12-07T12:00:00.000Z",
  creator: null,
  updater: null,
};
const aglomerados: Sector = { id: 2, name: "Terminados Aglomerados", ...audit };
const monoliticos: Sector = { id: 3, name: "Terminados Monolíticos", ...audit };
const category = (id: number, name: string, sector: Sector): Category => ({
  id,
  name,
  sector: { id: sector.id, name: sector.name },
  ...audit,
});
const altaAlumina = category(5, "Alta Alúmina", aglomerados);
const autofluyentes = category(6, "Autofluyentes", monoliticos);
const pageOf = <T,>(items: T[]): Page<T> => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 20,
});

const product = (
  id: number,
  name: string,
  code: string,
  cat: Category,
  revision: { number: number; date: string },
): Product => ({
  id,
  name,
  code,
  category: { id: cat.id, name: cat.name, sector: cat.sector },
  currentRevision: revision,
  ...audit,
});
const carboxite = product(1, "CARBOXITE 101 # 8060/56B", "A023", altaAlumina, {
  number: 5,
  date: "2014-08-29",
});
const superflow = product(2, "SUPERFLOW 80 FM", "M584", autofluyentes, {
  number: 1,
  date: "2021-05-11",
});

const attribute = (
  id: number,
  name: string,
  block: Attribute["block"],
  valueType: Attribute["valueType"],
  unit: string | null = null,
) => ({ id, name, block, valueType, unit });
const descripcion = attribute(1, "Descripción", "HEADER", "TEXT");
const liga = attribute(2, "Liga", "HEADER", "OPTION");
const al2o3 = attribute(3, "Al2O3", "CHEMICAL_COMPOSITION", "NUMBER", "%");
const variacion = attribute(4, "Variación lineal permanente", "PHYSICAL_PROPERTIES", "NUMBER", "%");
const compresion = attribute(5, "Módulo resistencia a la compresión en frío", "PHYSICAL_PROPERTIES", "SERIES", "N/mm²");
const granulometria = attribute(6, "Granulometría", "PHYSICAL_PROPERTIES", "NUMBER", "mm");

const bounds = { qualifier: null, minValue: null, maxValue: null };
const value = (
  attr: SheetValue["attribute"],
  position: number | null,
  changes: Partial<SheetValue> = {},
): SheetValue => ({
  text: null,
  condition: null,
  option: null,
  points: [],
  attribute: attr,
  position,
  ...bounds,
  ...changes,
});
const revision = (number: number, values: SheetValue[]): Revision => ({
  id: number,
  number,
  date: number === 1 ? "2021-05-11" : "2022-01-10",
  isCurrent: number === 2,
  values,
  detail: null,
  ...audit,
});
const current = revision(2, [
  value(descripcion, 0, { text: "Hormigón refractario" }),
  value(liga, 1, { option: { id: 20, value: "hidráulica" } }),
  value(al2o3, 2, { text: "> 80" }),
  value(variacion, 3, { text: "-0.2", condition: "5 hs, 1665 ºC" }),
  value(compresion, 4, {
    points: [
      { position: 0, temperature: 110, text: "> 60", ...bounds },
      { position: 1, temperature: 816, text: "> 70", ...bounds },
    ],
  }),
  value(granulometria, 5, { text: "0 - 6" }),
]);
const detail: ProductDetail = {
  ...superflow,
  creator: null,
  updater: null,
  currentRevision: { number: 2, date: "2022-01-10" },
  revision: current,
  tags: [
    {
      dimension: { id: 2, name: "Aplicación o equipo", isActive: true },
      tags: [
        { id: 30, name: "Reparaciones y mantenimiento", isActive: true },
        { id: 31, name: "Quemadores", isActive: false },
      ],
    },
  ],
};
const tagOf = (id: number, name: string, isActive = true) => ({
  id,
  name,
  position: id,
  ...audit,
  isActive,
});
const dimensions: TagDimension[] = [
  {
    id: 1,
    name: "Industria",
    position: 1,
    ...audit,
    tags: [tagOf(10, "Siderurgia"), tagOf(11, "Vidrio")],
  },
  {
    id: 2,
    name: "Aplicación o equipo",
    position: 2,
    ...audit,
    tags: [
      tagOf(30, "Reparaciones y mantenimiento"),
      tagOf(31, "Quemadores", false),
      tagOf(32, "Calderas", false),
    ],
  },
];
const row = (attr: SheetValue["attribute"], position: number, required = false): TemplateRow => ({
  position,
  required,
  attribute: { ...attr, filterable: true, isActive: true },
});
const template: SectorTemplate = {
  sector: { id: monoliticos.id, name: monoliticos.name, isActive: true },
  items: [
    row(descripcion, 0, true),
    row(liga, 1),
    row(al2o3, 2),
    row(variacion, 3),
    row(compresion, 4),
    row(granulometria, 5),
  ],
};
const ligaAttribute: Attribute = {
  ...liga,
  ...audit,
  filterable: true,
  options: [
    { id: 20, value: "hidráulica", position: 0, isActive: true },
    { id: 21, value: "cerámica", position: 1, isActive: true },
  ],
};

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
  vi.spyOn(api.sectors, "list").mockResolvedValue(pageOf([aglomerados, monoliticos]));
  vi.spyOn(api.tags, "list").mockImplementation(async (includeInactive) =>
    includeInactive
      ? dimensions
      : dimensions.map((item) => ({
          ...item,
          tags: item.tags.filter((tag) => tag.isActive),
        })),
  );
  vi.spyOn(api.categories, "list").mockImplementation(async ({ sectorId }) =>
    pageOf(
      [altaAlumina, autofluyentes].filter(
        (item) => sectorId === undefined || item.sector.id === sectorId,
      ),
    ),
  );
});

describe("ProductsView", () => {
  it("lists products with their current revision and filters them", async () => {
    const list = vi
      .spyOn(api.products, "list")
      .mockResolvedValue(pageOf([carboxite, superflow]));
    render(<ProductsView actor={master} />);
    const table = await screen.findByRole("table");
    expect(within(table).getByText("Rev.5 · 29/08/2014")).toBeInTheDocument();
    expect(within(table).getByText("Autofluyentes")).toBeInTheDocument();

    await screen.findByRole("option", { name: "Autofluyentes (Terminados Monolíticos)" });
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por categoría" }),
      "Autofluyentes (Terminados Monolíticos)",
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoryId: 6, page: 1 }),
        expect.any(AbortSignal),
      ),
    );

    // Choosing a sector drops a category of another sector.
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filtrar por sector" }),
      "Terminados Aglomerados",
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ sectorId: 2 }),
        expect.any(AbortSignal),
      ),
    );
    expect(list.mock.lastCall?.[0].categoryId).toBeUndefined();
    expect(
      await screen.findByRole("option", { name: "Alta Alúmina" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: /Autofluyentes/ }),
    ).not.toBeInTheDocument();
  });

  it("filters by tags and clears them", async () => {
    const list = vi
      .spyOn(api.products, "list")
      .mockResolvedValue(pageOf([carboxite, superflow]));
    render(<ProductsView actor={master} />);
    await screen.findByRole("table");
    const trigger = await screen.findByRole("button", {
      name: "Filtrar por Etiquetas",
    });
    expect(trigger).toHaveAccessibleDescription(
      "Coinciden todas las etiquetas elegidas.",
    );
    await userEvent.click(trigger);
    expect(screen.getByRole("searchbox", { name: "Buscar etiqueta" })).toHaveFocus();
    expect(
      screen.getByRole("group", { name: "Industria" }),
    ).toBeInTheDocument();
    // Inactive tags are not offered.
    expect(
      screen.queryByRole("checkbox", { name: "Quemadores" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Siderurgia" }),
    );
    // Picking keeps the panel open for the next tag.
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Reparaciones y mantenimiento" }),
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ tagIds: [10, 30], page: 1 }),
        expect.any(AbortSignal),
      ),
    );
    await userEvent.keyboard("{Escape}");
    const updated = screen.getByRole("button", { name: "Filtrar por Etiquetas (2)" });
    expect(updated).toHaveFocus();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    await waitFor(() =>
      expect(list.mock.lastCall?.[0].tagIds).toBeUndefined(),
    );
  });

  it("shows active products by default, filters by status and clears", async () => {
    const list = vi
      .spyOn(api.products, "list")
      .mockResolvedValue({ ...pageOf([carboxite, superflow]), total: 45 });
    render(<ProductsView actor={master} />);
    await screen.findByRole("table");
    expect(list).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, search: "", isActive: true },
      expect.any(AbortSignal),
    );
    const status = screen.getByRole("combobox", { name: "Filtrar por estado" });
    expect(status).toHaveValue("active");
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
    expect(list.mock.lastCall?.[0]).toEqual({ page: 1, pageSize: 20, search: "" });

    await userEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(list.mock.lastCall?.[0]).toMatchObject({ page: 1, isActive: true });
    expect(status).toHaveValue("active");
  });

  it("drops chosen tags that are no longer offered", async () => {
    const onChange = vi.fn();
    // 32 (Calderas) is inactive and 99 no longer exists.
    render(<TagFilter value={[11, 32, 99]} onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([11]));
  });

  it("searches the tags ignoring case and accents", async () => {
    vi.mocked(api.tags.list).mockResolvedValue([
      {
        ...dimensions[0],
        tags: [...dimensions[0].tags, tagOf(12, "Cerámica")],
      },
      { ...dimensions[1], tags: [dimensions[1].tags[0]] },
    ]);
    render(<TagFilter value={[]} onChange={vi.fn()} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Filtrar por Etiquetas" }),
    );
    const search = screen.getByRole("searchbox", { name: "Buscar etiqueta" });

    await userEvent.type(search, "  CERAMICA ");
    expect(screen.getByRole("checkbox", { name: "Cerámica" })).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Aplicación o equipo" })).not.toBeInTheDocument();

    // A dimension's name shows all its tags.
    await userEvent.clear(search);
    await userEvent.type(search, "aplicacion");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(
      screen.getByRole("checkbox", { name: "Reparaciones y mantenimiento" }),
    ).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "zzz");
    expect(screen.getByText("Sin resultados.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("clears the search when the panel reopens", async () => {
    render(<TagFilter value={[]} onChange={vi.fn()} />);
    const trigger = await screen.findByRole("button", { name: "Filtrar por Etiquetas" });
    await userEvent.click(trigger);
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Buscar etiqueta" }),
      "vidrio",
    );
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(trigger);
    expect(screen.getByRole("searchbox", { name: "Buscar etiqueta" })).toHaveValue("");
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  });

  it("allows at most 20 tags", async () => {
    const many = Array.from({ length: 21 }, (_, index) =>
      tagOf(100 + index, `Etiqueta ${index + 1}`),
    );
    vi.mocked(api.tags.list).mockResolvedValue([{ ...dimensions[0], tags: many }]);
    const onChange = vi.fn();
    const chosen = many.slice(0, 20).map((tag) => tag.id);
    render(<TagFilter value={chosen} onChange={onChange} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Filtrar por Etiquetas (20)" }),
    );
    expect(screen.getByRole("checkbox", { name: "Etiqueta 21" })).toBeDisabled();
    const first = screen.getByRole("checkbox", { name: "Etiqueta 1" });
    expect(first).toBeChecked();
    expect(first).toBeEnabled();
    await userEvent.click(first);
    expect(onChange).toHaveBeenLastCalledWith(chosen.slice(1));
  });

  it.each([
    [productEditor, true],
    [productReader, false],
  ])("offers to create products with FULL in Productos (%o)", async (actor, shown) => {
    vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
    render(<ProductsView actor={actor} />);
    await screen.findByRole("table");
    expect(
      screen.queryAllByRole("button", { name: "Nuevo producto" }),
    ).toHaveLength(shown ? 1 : 0);
  });

  /** An EMPLOYEE with FULL in Productos and the given other levels. */
  const productWriter = (levels: Partial<PermissionMap>) =>
    sessionUser(
      { id: 6, username: "writer", role: "EMPLOYEE" },
      { PRODUCTS: "FULL", ...levels },
    );
  async function rowActions(actor: SessionUser) {
    render(<ProductsView actor={actor} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", { name: "Acciones de SUPERFLOW 80 FM (M584)" }),
    );
    const menu = await screen.findByRole("menu");
    return within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
  }

  it.each<[Partial<PermissionMap>, boolean, string[]]>([
    // The sheet editor also reads the sectors, categories and attributes.
    [{ ATTRIBUTES: "NONE" }, false, ["Editar", "Ver ficha", "Información", "Dar de baja"]],
    [{ SECTORS: "NONE" }, false, ["Editar", "Ver ficha", "Información", "Dar de baja"]],
    // The product dialog reads the categories of the sector.
    [{ CATEGORIES: "NONE" }, false, ["Ver ficha", "Información", "Dar de baja"]],
  ])(
    "hides the forms whose lists cannot be read (%o)",
    async (levels, creates, items) => {
      vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
      expect(await rowActions(productWriter(levels))).toEqual(items);
      expect(
        screen.queryAllByRole("button", { name: "Nuevo producto" }),
      ).toHaveLength(creates ? 1 : 0);
    },
  );

  it("hides each filter whose list cannot be read", async () => {
    vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
    const reader = sessionUser(
      { id: 6, username: "reader", role: "EMPLOYEE" },
      { SECTORS: "NONE", TAGS: "NONE" },
    );
    render(<ProductsView actor={reader} />);
    await screen.findByRole("table");
    expect(
      screen.queryByRole("combobox", { name: "Filtrar por sector" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Filtrar por Etiquetas/ }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("option", { name: "Todas las categorías" }),
    ).toBeInTheDocument();
    // Nothing that would answer 403 is requested, so no error is shown.
    expect(api.sectors.list).not.toHaveBeenCalled();
    expect(api.tags.list).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Reintentar filtros" }),
    ).not.toBeInTheDocument();
  });

  it("hides the category filter without Categorías", async () => {
    vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
    render(
      <ProductsView
        actor={sessionUser(
          { id: 6, username: "reader", role: "EMPLOYEE" },
          { CATEGORIES: "NONE" },
        )}
      />,
    );
    await screen.findByRole("table");
    expect(
      screen.queryByRole("combobox", { name: "Filtrar por categoría" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Filtrar por sector" }),
    ).toBeInTheDocument();
    expect(api.categories.list).not.toHaveBeenCalled();
  });

  it("lets employees only view the sheets", async () => {
    vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
    render(<ProductsView actor={employee} />);
    await screen.findByRole("table");
    expect(
      screen.queryByRole("button", { name: "Nuevo producto" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Acciones de SUPERFLOW 80 FM (M584)" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Ver ficha" }),
    ).toHaveAttribute("href", "/catalogo/productos/2");
    expect(
      screen.queryByRole("menuitem", { name: "Editar" }),
    ).not.toBeInTheDocument();
  });

  describe("status and information", () => {
    const inactive: Product = { ...carboxite, isActive: false };

    async function pick(actor: SessionUser, label: string, item: string) {
      render(<ProductsView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: `Acciones de ${label}` }),
      );
      await userEvent.click(await screen.findByRole("menuitem", { name: item }));
    }

    it.each([
      [master, ["Editar", "Ver ficha", "Información", "Dar de baja"]],
      [admin, ["Editar", "Ver ficha", "Información", "Dar de baja"]],
      [employee, ["Ver ficha", "Información"]],
      // FULL in Productos is what counts, not the role nor other sections.
      [productEditor, ["Editar", "Ver ficha", "Información", "Dar de baja"]],
      [productReader, ["Ver ficha", "Información"]],
    ])("offers the row actions by role (%o)", async (actor, items) => {
      vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
      render(<ProductsView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: "Acciones de SUPERFLOW 80 FM (M584)" }),
      );
      const menu = await screen.findByRole("menu");
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(items);
    });

    it("deactivates an active row, reloads and offers to undo", async () => {
      const list = vi
        .spyOn(api.products, "list")
        .mockResolvedValue(pageOf([superflow]));
      const update = vi
        .spyOn(api.products, "update")
        .mockResolvedValue(detail);
      await pick(admin, "SUPERFLOW 80 FM (M584)", "Dar de baja");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(2, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "SUPERFLOW 80 FM (M584) se dio de baja.",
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
        expect(toast.success).toHaveBeenLastCalledWith(
          "SUPERFLOW 80 FM (M584) se dio de alta.",
          { position: "bottom-right" },
        ),
      );
    });

    it("reactivates an inactive row", async () => {
      vi.spyOn(api.products, "list").mockResolvedValue(pageOf([inactive]));
      const update = vi
        .spyOn(api.products, "update")
        .mockResolvedValue(detail);
      await pick(master, "CARBOXITE 101 # 8060/56B (A023)", "Dar de alta");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(1, { isActive: true }),
      );
    });

    it("reports a failure and keeps the list", async () => {
      const list = vi
        .spyOn(api.products, "list")
        .mockResolvedValue(pageOf([superflow]));
      vi.spyOn(api.products, "update").mockRejectedValue(
        new ApiError(403, "Sin permisos."),
      );
      await pick(admin, "SUPERFLOW 80 FM (M584)", "Dar de baja");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("Sin permisos.", {
          position: "bottom-right",
        }),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(1);
    });

    it("sends an expired session to the login page", async () => {
      vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
      vi.spyOn(api, "logout").mockResolvedValue(undefined);
      vi.spyOn(api.products, "update").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      await pick(admin, "SUPERFLOW 80 FM (M584)", "Dar de baja");
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(
          expect.stringMatching(/^\/login\?/),
        ),
      );
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("shows only who created and last edited the product", async () => {
      vi.spyOn(api.products, "list").mockResolvedValue(pageOf([superflow]));
      const get = vi.spyOn(api.products, "get").mockResolvedValue({
        ...detail,
        createdAt: "2026-12-01T13:05:00.000Z",
        updatedAt: "2026-12-02T18:40:00.000Z",
        creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
        updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
      });
      await pick(employee, "SUPERFLOW 80 FM (M584)", "Información");
      const dialog = within(await screen.findByRole("dialog"));
      expect(
        dialog.getByRole("heading", { name: "Información del producto" }),
      ).toBeInTheDocument();
      expect(
        dialog.getByText(
          "Quién creó SUPERFLOW 80 FM (M584) y quién lo modificó por última vez.",
        ),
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
      expect(get).toHaveBeenCalledWith(2, expect.any(AbortSignal));

      // The footer button; the corner X is also named "Cerrar".
      await userEvent.click(
        dialog.getByText("Cerrar", { selector: '[data-slot="button"]' }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: "Acciones de SUPERFLOW 80 FM (M584)" }),
      ).toHaveFocus();
    });
  });
});

describe("SheetView", () => {
  beforeEach(() => {
    vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.products, "revisions").mockResolvedValue([
      { ...revision(2, []), isCurrent: true },
      { ...revision(1, []), isCurrent: false },
    ]);
  });

  it.each([
    [productEditor, true],
    [productReader, false],
  ])("offers the sheet changes with FULL in Productos (%o)", async (actor, shown) => {
    render(<SheetView actor={actor} productId={2} />);
    await screen.findByRole("heading", { name: "SUPERFLOW 80 FM" });
    const count = shown ? 1 : 0;
    expect(screen.queryAllByRole("button", { name: "Nueva revisión" })).toHaveLength(count);
    expect(screen.queryAllByRole("link", { name: "Editar ficha" })).toHaveLength(count);
    expect(screen.queryAllByRole("button", { name: "Editar clasificación" })).toHaveLength(count);
  });

  it.each<[Partial<PermissionMap>, string[]]>([
    [{}, ["Editar datos", "Editar ficha", "Nueva revisión", "Editar clasificación"]],
    // "Editar clasificación" reads the tag dimensions.
    [{ TAGS: "NONE" }, ["Editar datos", "Editar ficha", "Nueva revisión"]],
    // The sheet editor, which "Nueva revisión" opens, reads the attributes.
    [{ ATTRIBUTES: "NONE" }, ["Editar datos", "Editar clasificación"]],
    // "Editar datos" reads the categories; so does the sheet editor.
    [{ CATEGORIES: "NONE" }, ["Editar clasificación"]],
  ])("offers only the sheet changes whose lists can be read (%o)", async (levels, shown) => {
    render(
      <SheetView
        actor={sessionUser(
          { id: 6, username: "writer", role: "EMPLOYEE" },
          { PRODUCTS: "FULL", ...levels },
        )}
        productId={2}
      />,
    );
    await screen.findByRole("heading", { name: "SUPERFLOW 80 FM" });
    const offered = [
      ["button", "Editar datos"],
      ["link", "Editar ficha"],
      ["button", "Nueva revisión"],
      ["button", "Editar clasificación"],
    ]
      .filter(([role, name]) => screen.queryByRole(role, { name }) !== null)
      .map(([, name]) => name);
    expect(offered).toEqual(shown);
  });

  it("lays out the sheet like the printed one", async () => {
    render(<SheetView actor={employee} productId={2} />);
    expect(await screen.findByRole("heading", { name: "SUPERFLOW 80 FM" })).toBeInTheDocument();
    expect(screen.getByText("Vigente")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Al₂O₃" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "> 80" })).toBeInTheDocument();
    // Number and unit are separate spans; the term's value reads as a whole.
    const shown = (term: string) => screen.getByText(term).nextElementSibling;
    expect(shown("Variación lineal permanente")).toHaveTextContent(
      "-0.2 % @ 5 hs, 1665 ºC",
    );
    const series = screen.getByRole("table", {
      name: "Módulo resistencia a la compresión en frío",
    });
    expect(within(series).getByRole("columnheader", { name: "@816 °C" })).toBeInTheDocument();
    expect(within(series).getByRole("cell", { name: "> 60" })).toBeInTheDocument();
    expect(shown("Granulometría")).toHaveTextContent("0 - 6 mm");
    expect(screen.getByText(/no deben considerarse como especificados/)).toBeInTheDocument();
    // Employees only read.
    expect(screen.queryByRole("button", { name: "Nueva revisión" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Editar ficha" })).not.toBeInTheDocument();
  });

  it("shows an earlier revision as history", async () => {
    const older = vi
      .spyOn(api.products, "revision")
      .mockResolvedValue(
        revision(1, [value(descripcion, 0, { text: "Texto de la Rev.1" })]),
      );
    render(<SheetView actor={master} productId={2} />);
    const select = await screen.findByRole("combobox", { name: "Revisión" });
    await screen.findByRole("option", { name: "Rev.1 · 11/05/2021" });
    await userEvent.selectOptions(select, "Rev.1 · 11/05/2021");
    expect(await screen.findByText("Texto de la Rev.1")).toBeInTheDocument();
    expect(older).toHaveBeenCalledWith(2, 1, expect.any(AbortSignal));
    expect(screen.getByText("Histórica")).toBeInTheDocument();
  });

  it("opens the new revision as an unsaved draft, without calling the API", async () => {
    const writes = (["newRevision", "saveRevision", "create", "update"] as const).map(
      (method) => vi.spyOn(api.products, method),
    );
    render(<SheetView actor={master} productId={2} />);
    await userEvent.click(await screen.findByRole("button", { name: "Nueva revisión" }));
    const number = await screen.findByRole("textbox", { name: "Número de revisión" });
    expect(number).toHaveValue("3");
    await userEvent.clear(number);
    await userEvent.type(number, "2");
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText("El número debe ser mayor que 2.")).toBeInTheDocument();

    await userEvent.clear(number);
    await userEvent.type(number, "3");
    const detailBox = screen.getByRole("textbox", { name: "Detalle *" });
    expect(detailBox).toHaveAccessibleDescription(/Motivo de la nueva revisión\./);
    expect(detailBox).toHaveAttribute("maxlength", "1000");
    // Required: blank text is not a reason.
    await userEvent.type(detailBox, "   ");
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      await screen.findByText("Indique el motivo de la nueva revisión."),
    ).toBeInTheDocument();
    expect(detailBox).toHaveAttribute("aria-invalid", "true");
    expect(router.push).not.toHaveBeenCalled();

    await userEvent.clear(detailBox);
    await userEvent.type(detailBox, "  Cambio de proveedor.  ");
    expect(screen.getByText("24/1000")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    const url = new URL(String(router.push.mock.calls[0]?.[0]), "http://localhost");
    expect(url.pathname).toBe("/catalogo/productos/2/editar");
    expect(url.searchParams.get("nueva")).toBe("3");
    expect(url.searchParams.get("fecha")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(url.searchParams.get("detalle")).toBe("Cambio de proveedor.");
    // Nothing exists on the server until the draft is saved.
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  describe("new revision from a historic one", () => {
    const action = "Usar como base";

    beforeEach(() => {
      vi.spyOn(api.products, "revision").mockResolvedValue(
        revision(1, [value(descripcion, 0, { text: "Texto de la Rev.1" })]),
      );
    });

    async function viewRevision1() {
      const select = await screen.findByRole("combobox", { name: "Revisión" });
      await screen.findByRole("option", { name: "Rev.1 · 11/05/2021" });
      await userEvent.selectOptions(select, "Rev.1 · 11/05/2021");
      await screen.findByText("Texto de la Rev.1");
    }

    it("is offered only on a historic revision", async () => {
      render(<SheetView actor={productEditor} productId={2} />);
      await screen.findByRole("heading", { name: "SUPERFLOW 80 FM" });
      expect(screen.queryByRole("button", { name: action })).not.toBeInTheDocument();
      await viewRevision1();
      expect(screen.getByRole("button", { name: action })).toBeInTheDocument();
    });

    it.each<[string, SessionUser]>([
      ["reads products only", productReader],
      ["cannot read the attributes", sessionUser(
        { id: 6, username: "writer", role: "EMPLOYEE" },
        { PRODUCTS: "FULL", ATTRIBUTES: "NONE" },
      )],
    ])("is not offered to a user who %s", async (_label, actor) => {
      render(<SheetView actor={actor} productId={2} />);
      await viewRevision1();
      expect(screen.queryByRole("button", { name: "Nueva revisión" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: action })).not.toBeInTheDocument();
    });

    it("pre-fills the dialog and opens a draft of the copy without calling the API", async () => {
      const writes = (["newRevision", "saveRevision", "create", "update"] as const).map(
        (method) => vi.spyOn(api.products, method),
      );
      render(<SheetView actor={master} productId={2} />);
      await viewRevision1();
      await userEvent.click(screen.getByRole("button", { name: action }));
      const dialog = await screen.findByRole("dialog", {
        name: "Nueva revisión a partir de la Rev.1",
      });
      expect(dialog).toHaveAccessibleDescription(
        "Parte de una copia de la Rev.1. Se crea recién al guardar la ficha.",
      );
      expect(within(dialog).getByRole("textbox", { name: "Número de revisión" })).toHaveValue("3");
      expect(within(dialog).getByLabelText("Fecha")).toHaveValue(today());
      const detailBox = within(dialog).getByRole("textbox", { name: "Detalle *" });
      expect(detailBox).toHaveValue("Basada en la Rev.1");
      // Still required once the suggestion is erased.
      await userEvent.clear(detailBox);
      await userEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
      expect(
        await screen.findByText("Indique el motivo de la nueva revisión."),
      ).toBeInTheDocument();
      await userEvent.type(detailBox, "Vuelve la fórmula anterior.");
      await userEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
      const url = new URL(String(router.push.mock.calls[0]?.[0]), "http://localhost");
      expect(url.pathname).toBe("/catalogo/productos/2/editar");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        nueva: "3",
        fecha: today(),
        detalle: "Vuelve la fórmula anterior.",
        base: "1",
      });
      for (const write of writes) expect(write).not.toHaveBeenCalled();
    });

    it("cancels the dialog without calling the API", async () => {
      const writes = (["newRevision", "saveRevision", "create", "update"] as const).map(
        (method) => vi.spyOn(api.products, method),
      );
      render(<SheetView actor={master} productId={2} />);
      await viewRevision1();
      await userEvent.click(screen.getByRole("button", { name: action }));
      const dialog = await screen.findByRole("dialog");
      await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(router.push).not.toHaveBeenCalled();
      for (const write of writes) expect(write).not.toHaveBeenCalled();
    });
  });

  it("rejects a revision number the API would not accept", async () => {
    render(<SheetView actor={master} productId={2} />);
    await userEvent.click(await screen.findByRole("button", { name: "Nueva revisión" }));
    const number = await screen.findByRole("textbox", { name: "Número de revisión" });
    await userEvent.clear(number);
    await userEvent.type(number, "10000");
    await userEvent.type(screen.getByRole("textbox", { name: "Detalle *" }), "x");
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText("El número no puede superar 9999.")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("shows the detail and audit of the selected revision", async () => {
    const ana = { id: 2, username: "agomez", firstName: "Ana", lastName: "Gómez" };
    const luis = { id: 4, username: "lperez", firstName: "Luis", lastName: "Pérez" };
    vi.spyOn(api.products, "get").mockResolvedValue({
      ...detail,
      revision: {
        ...current,
        detail: "Cambio de proveedor.\nNueva liga.",
        creator: ana,
        createdAt: "2026-12-07T12:00:00.000Z",
        updater: luis,
        updatedAt: "2026-12-08T15:30:00.000Z",
      },
    });
    vi.spyOn(api.products, "revision").mockResolvedValue(revision(1, []));
    render(<SheetView actor={employee} productId={2} />);
    const card = await screen.findByLabelText("Datos de la revisión");
    expect(within(card).getByText(/Cambio de proveedor\./)).toHaveTextContent(
      "Cambio de proveedor. Nueva liga.",
    );
    expect(
      within(card).getByText(
        `Ana Gómez · ${formatDateTime("2026-12-07T12:00:00.000Z")}`,
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        `Luis Pérez · ${formatDateTime("2026-12-08T15:30:00.000Z")}`,
      ),
    ).toBeInTheDocument();

    // The card follows the revision chosen in the select.
    const select = screen.getByRole("combobox", { name: "Revisión" });
    await screen.findByRole("option", { name: "Rev.1 · 11/05/2021" });
    await userEvent.selectOptions(select, "Rev.1 · 11/05/2021");
    const older = await screen.findByLabelText("Datos de la revisión");
    expect(await within(older).findByText("Sin detalle")).toBeInTheDocument();
    expect(within(older).getByText("Sin registro")).toBeInTheDocument();
    expect(within(older).getByText("Sin modificaciones")).toBeInTheDocument();
    expect(within(older).queryByText(/Ana Gómez/)).not.toBeInTheDocument();
  });
});

describe("SheetEditor", () => {
  beforeEach(() => {
    vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.templates, "get").mockResolvedValue(template);
    vi.spyOn(api.attributes, "list").mockResolvedValue(pageOf([ligaAttribute]));
  });

  async function openEditor() {
    render(<SheetEditor mode="edit" productId={2} />);
    return screen.findByRole("textbox", { name: "Descripción *" });
  }

  it("links to the sector template when it is empty", async () => {
    vi.spyOn(api.templates, "get").mockResolvedValue({ ...template, items: [] });
    render(<SheetEditor mode="edit" productId={2} />);
    const link = await screen.findByRole("link", { name: "Armar plantilla" });
    expect(link).toHaveAttribute(
      "href",
      `/catalogo/sectores/${monoliticos.id}/plantilla`,
    );
  });

  it("saves the current revision with every value", async () => {
    const save = vi.spyOn(api.products, "saveRevision").mockResolvedValue(current);
    await openEditor();
    expect(screen.getByRole("combobox", { name: "Liga" })).toHaveValue("20");
    expect(screen.getByText(/0 - 6 \(grano máximo 6 mm\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/catalogo/productos/2"));
    expect(save).toHaveBeenCalledWith(2, 2, {
      date: "2022-01-10",
      values: [
        { attributeId: 1, text: "Hormigón refractario" },
        { attributeId: 2, optionId: 20 },
        { attributeId: 3, text: "> 80" },
        { attributeId: 4, text: "-0.2", condition: "5 hs, 1665 ºC" },
        {
          attributeId: 5,
          points: [
            { temperature: 110, text: "> 60" },
            { temperature: 816, text: "> 70" },
          ],
        },
        { attributeId: 6, text: "0 - 6" },
      ],
      detail: null,
    });
  });

  describe("new revision draft", () => {
    const draft = { number: 3, date: "2026-12-07", detail: "Cambio de proveedor." };

    async function openDraft() {
      render(<SheetEditor mode="edit" productId={2} draft={draft} />);
      return screen.findByRole("textbox", { name: "Descripción *" });
    }

    it("starts from a copy of the current revision and says it is not saved", async () => {
      const description = await openDraft();
      expect(
        screen.getByRole("heading", { name: "Nueva revisión · Rev.3 (sin guardar)" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Copia de la Rev.2, todavía sin guardar")).toBeInTheDocument();
      expect(description).toHaveValue("Hormigón refractario");
      expect(screen.getByRole("combobox", { name: "Liga" })).toHaveValue("20");
      expect(screen.getByRole("textbox", { name: "Número de revisión *" })).toHaveValue("3");
      expect(screen.getByLabelText("Fecha de la revisión *")).toHaveValue("2026-12-07");
      expect(screen.getByRole("textbox", { name: "Detalle *" })).toHaveValue(
        "Cambio de proveedor.",
      );
    });

    it("cancels without calling the API", async () => {
      const writes = (["newRevision", "saveRevision", "create", "update"] as const).map(
        (method) => vi.spyOn(api.products, method),
      );
      await openDraft();
      const cancel = screen.getByRole("link", { name: "Cancelar" });
      expect(cancel).toHaveAttribute("href", "/catalogo/productos/2");
      // jsdom cannot load another document; the click is what matters.
      cancel.addEventListener("click", (event) => event.preventDefault());
      await userEvent.click(cancel);
      for (const write of writes) expect(write).not.toHaveBeenCalled();
    });

    it("creates the revision with its values only on save", async () => {
      const save = vi.spyOn(api.products, "saveRevision");
      const create = vi.spyOn(api.products, "newRevision").mockResolvedValue(revision(3, []));
      const description = await openDraft();
      await userEvent.clear(description);
      await userEvent.type(description, "Hormigón nuevo");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith("/catalogo/productos/2"),
      );
      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(2, {
        number: 3,
        date: "2026-12-07",
        detail: "Cambio de proveedor.",
        values: [
          { attributeId: 1, text: "Hormigón nuevo" },
          { attributeId: 2, optionId: 20 },
          { attributeId: 3, text: "> 80" },
          { attributeId: 4, text: "-0.2", condition: "5 hs, 1665 ºC" },
          {
            attributeId: 5,
            points: [
              { temperature: 110, text: "> 60" },
              { temperature: 816, text: "> 70" },
            ],
          },
          { attributeId: 6, text: "0 - 6" },
        ],
      });
      expect(save).not.toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith("Revisión 3 creada.");
    });

    it("requires the detail and a number above the current revision", async () => {
      const create = vi.spyOn(api.products, "newRevision");
      await openDraft();
      const number = screen.getByRole("textbox", { name: "Número de revisión *" });
      await userEvent.clear(number);
      await userEvent.type(number, "2");
      await userEvent.clear(screen.getByRole("textbox", { name: "Detalle *" }));
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(
        await screen.findByText("El número debe ser mayor que 2 y no superar 9999."),
      ).toBeInTheDocument();
      expect(screen.getByText("Indique el motivo de la nueva revisión.")).toBeInTheDocument();
      expect(create).not.toHaveBeenCalled();
    });

    it("shows a server error on the number in the editor", async () => {
      vi.spyOn(api.products, "newRevision").mockRejectedValue(
        new ApiError(
          400,
          "El número debe ser mayor que el de la revisión vigente (Rev. 3).",
          "number",
        ),
      );
      await openDraft();
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(
        await screen.findByText(
          "El número debe ser mayor que el de la revisión vigente (Rev. 3).",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Número de revisión *" })).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(router.replace).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
    });

    it("shows a server error that is not about a field", async () => {
      vi.spyOn(api.products, "newRevision").mockRejectedValue(
        new ApiError(409, "Ya existe la revisión 3.", "other"),
      );
      await openDraft();
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(await screen.findByText("Ya existe la revisión 3.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Recargar" })).toBeInTheDocument();
    });

    describe("copying a historic revision", () => {
      const restore = { ...draft, detail: "Basada en la Rev.1", base: 1 };
      const permeabilidad = attribute(50, "Permeabilidad", "PHYSICAL_PROPERTIES", "NUMBER", "cdarcy");
      const rev1 = revision(1, [
        value(descripcion, 0, { text: "Hormigón de la Rev.1" }),
        value(liga, 1, { option: { id: 21, value: "cerámica" } }),
        value(al2o3, 2, { text: "> 70" }),
      ]);

      async function openCopy(base: Revision = rev1) {
        const load = vi.spyOn(api.products, "revision").mockResolvedValue(base);
        render(<SheetEditor mode="edit" productId={2} draft={restore} />);
        const description = await screen.findByRole("textbox", { name: "Descripción *" });
        expect(load).toHaveBeenCalledWith(2, 1, expect.any(AbortSignal));
        return description;
      }

      it("loads that revision's values and says it is an unsaved copy", async () => {
        const description = await openCopy();
        expect(screen.getByText("Copia de la Rev.1, todavía sin guardar")).toBeInTheDocument();
        expect(screen.getByText(/la Rev\.2 queda como histórica y la Rev\.1 no cambia\./)).toBeInTheDocument();
        expect(description).toHaveValue("Hormigón de la Rev.1");
        expect(screen.getByRole("combobox", { name: "Liga" })).toHaveValue("21");
        expect(screen.getByRole("textbox", { name: "Al₂O₃ (%)" })).toHaveValue("> 70");
        // Values the copied revision did not have start empty.
        expect(screen.getByRole("textbox", { name: /^Granulometría/ })).toHaveValue("");
        expect(screen.getByRole("textbox", { name: "Número de revisión *" })).toHaveValue("3");
      });

      it("creates one revision with the copied values on save", async () => {
        const save = vi.spyOn(api.products, "saveRevision");
        const create = vi.spyOn(api.products, "newRevision").mockResolvedValue(revision(3, []));
        await openCopy();
        await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
        await waitFor(() =>
          expect(router.replace).toHaveBeenCalledWith("/catalogo/productos/2"),
        );
        expect(create).toHaveBeenCalledTimes(1);
        expect(create).toHaveBeenCalledWith(2, {
          number: 3,
          date: "2026-12-07",
          detail: "Basada en la Rev.1",
          values: [
            { attributeId: 1, text: "Hormigón de la Rev.1" },
            { attributeId: 2, optionId: 21 },
            { attributeId: 3, text: "> 70" },
          ],
        });
        expect(save).not.toHaveBeenCalled();
      });

      it("cancels without calling the API", async () => {
        const writes = (["newRevision", "saveRevision", "create", "update"] as const).map(
          (method) => vi.spyOn(api.products, method),
        );
        await openCopy();
        const cancel = screen.getByRole("link", { name: "Cancelar" });
        expect(cancel).toHaveAttribute("href", "/catalogo/productos/2");
        cancel.addEventListener("click", (event) => event.preventDefault());
        await userEvent.click(cancel);
        for (const write of writes) expect(write).not.toHaveBeenCalled();
      });

      it("sends a revision the product does not have back to the product", async () => {
        vi.spyOn(api.products, "revision").mockRejectedValue(
          new ApiError(404, "La revisión no existe."),
        );
        const create = vi.spyOn(api.products, "newRevision");
        render(<SheetEditor mode="edit" productId={2} draft={restore} />);
        await waitFor(() =>
          expect(router.replace).toHaveBeenCalledWith("/catalogo/productos/2"),
        );
        expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
        expect(create).not.toHaveBeenCalled();
      });

      it("offers to retry when the revision cannot be loaded", async () => {
        const load = vi
          .spyOn(api.products, "revision")
          .mockRejectedValueOnce(new ApiError(503, "Sin conexión."))
          .mockResolvedValue(rev1);
        render(<SheetEditor mode="edit" productId={2} draft={restore} />);
        expect(await screen.findByText("No se pudo cargar la revisión")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
        expect(await screen.findByRole("textbox", { name: "Descripción *" })).toHaveValue(
          "Hormigón de la Rev.1",
        );
        expect(load).toHaveBeenCalledTimes(2);
        expect(router.replace).not.toHaveBeenCalled();
      });

      it("marks every deactivated option before sending", async () => {
        vi.spyOn(api.attributes, "list").mockResolvedValue(
          pageOf([
            {
              ...ligaAttribute,
              options: [
                { id: 20, value: "hidráulica", position: 0, isActive: true },
                { id: 21, value: "cerámica", position: 1, isActive: false },
              ],
            },
          ]),
        );
        const create = vi.spyOn(api.products, "newRevision").mockResolvedValue(revision(3, []));
        await openCopy();
        const ligaSelect = screen.getByRole("combobox", { name: "Liga" });
        expect(ligaSelect).toHaveValue("21");
        expect(screen.getByText("La opción seleccionada está inactiva; elija otra.")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
        expect(
          await screen.findByText(
            "La opción seleccionada está inactiva; elija otra o deje el campo sin valor.",
          ),
        ).toBeInTheDocument();
        expect(ligaSelect).toHaveAttribute("aria-invalid", "true");
        expect(create).not.toHaveBeenCalled();

        await userEvent.selectOptions(ligaSelect, "hidráulica");
        await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
        await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
        expect(create.mock.lastCall?.[1].values).toContainEqual({ attributeId: 2, optionId: 20 });
      });

      it("asks before leaving out values that are no longer in the template", async () => {
        const create = vi.spyOn(api.products, "newRevision").mockResolvedValue(revision(3, []));
        await openCopy({
          ...rev1,
          values: [...rev1.values, value(permeabilidad, null, { text: "75" })],
        });
        expect(screen.getByText(/Permeabilidad: estos valores no forman parte/)).toHaveTextContent(
          /no se copiarán a la Rev\.3 al guardar/,
        );
        await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
        expect(create).not.toHaveBeenCalled();
        await userEvent.click(await screen.findByRole("button", { name: "Quitar y guardar" }));
        await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
        expect(
          create.mock.lastCall?.[1].values.some((item) => item.attributeId === 50),
        ).toBe(false);
      });
    });
  });

  it("marks required values before sending", async () => {
    const save = vi.spyOn(api.products, "saveRevision");
    const description = await openEditor();
    await userEvent.clear(description);
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Este valor es obligatorio.")).toBeInTheDocument();
    expect(description).toHaveAttribute("aria-invalid", "true");
    expect(save).not.toHaveBeenCalled();
  });

  it("shows a server error on the value it belongs to", async () => {
    vi.spyOn(api.products, "saveRevision").mockRejectedValue(
      new ApiError(400, "El valor de Al2O3 no es un número válido.", "values.3"),
    );
    await openEditor();
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(
      await screen.findByText("El valor de Al2O3 no es un número válido."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Al₂O₃ (%)" })).toHaveFocus(),
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it("edits the detail of the revision", async () => {
    vi.spyOn(api.products, "get").mockResolvedValue({
      ...detail,
      revision: { ...current, detail: "Cambio de proveedor." },
    });
    const save = vi.spyOn(api.products, "saveRevision").mockResolvedValue(current);
    await openEditor();
    // Optional on edit; the API refuses to erase it on later revisions.
    const detailBox = screen.getByRole("textbox", { name: "Detalle" });
    expect(detailBox).toHaveValue("Cambio de proveedor.");
    await userEvent.clear(detailBox);
    await userEvent.type(detailBox, " Nueva liga. ");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[2]).toMatchObject({ detail: "Nueva liga." });
  });

  it("creates the first revision with an optional detail", async () => {
    vi.spyOn(api.sectors, "list").mockResolvedValue(pageOf([monoliticos]));
    vi.spyOn(api.categories, "list").mockResolvedValue(pageOf([autofluyentes]));
    const create = vi.spyOn(api.products, "create").mockResolvedValue(detail);
    render(<SheetEditor mode="create" />);
    await userEvent.type(screen.getByRole("textbox", { name: "Nombre *" }), "SUPERFLOW 80 FM");
    await userEvent.type(screen.getByRole("textbox", { name: "Código de fórmula *" }), "M584");
    await screen.findByRole("option", { name: monoliticos.name });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Sector *" }), monoliticos.name);
    await screen.findByRole("option", { name: autofluyentes.name });
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Categoría *" }),
      autofluyentes.name,
    );
    await userEvent.type(await screen.findByRole("textbox", { name: "Descripción *" }), "Hormigón");
    // No asterisk: the first revision may go without detail.
    expect(screen.getByRole("textbox", { name: "Detalle" })).toHaveAccessibleDescription(
      /opcional/,
    );
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]?.[0].revision).not.toHaveProperty("detail");
  });

  it("shows on the detail why it cannot be erased", async () => {
    vi.spyOn(api.products, "get").mockResolvedValue({
      ...detail,
      revision: { ...current, detail: "Cambio de proveedor." },
    });
    const message =
      "El detalle de esta revisión no se puede borrar. Indique el motivo de la revisión.";
    const save = vi
      .spyOn(api.products, "saveRevision")
      .mockRejectedValue(new ApiError(400, message, "detail"));
    await openEditor();
    const detailBox = screen.getByRole("textbox", { name: "Detalle" });
    await userEvent.clear(detailBox);
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(save.mock.calls[0]?.[2]).toMatchObject({ detail: null });
    await waitFor(() => expect(detailBox).toHaveFocus());
  });
});

describe("buildValues", () => {
  const rows = [row(variacion, 0), row(compresion, 1)];
  const empty = { text: "", optionId: "", condition: "", points: [] };

  it("rejects a condition without a value", () => {
    expect(
      buildValues(rows, { 4: { ...empty, condition: "5 hs" } }),
    ).toEqual({ errors: { "values.4": "Ingrese el valor al que corresponde la condición." } });
  });

  it("rejects a series temperature without a value", () => {
    expect(
      buildValues(rows, {
        5: { ...empty, points: [{ key: 1, temperature: "110", text: "" }] },
      }),
    ).toEqual({ errors: { "values.5": "Ingrese el valor de cada temperatura." } });
  });

  it("keeps points without a temperature", () => {
    expect(
      buildValues(rows, {
        5: { ...empty, points: [{ key: 1, temperature: "", text: "71" }] },
      }),
    ).toEqual({
      values: [{ attributeId: 5, points: [{ temperature: null, text: "71" }] }],
    });
  });
});

describe("review fixes", () => {
  beforeEach(() => {
    vi.spyOn(api.templates, "get").mockResolvedValue(template);
    vi.spyOn(api.attributes, "list").mockResolvedValue(pageOf([ligaAttribute]));
  });

  it("offers to reload when a newer revision exists", async () => {
    const get = vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.products, "saveRevision").mockRejectedValue(
      new ApiError(409, "Solo se puede modificar la revisión vigente.", "number"),
    );
    render(<SheetEditor mode="edit" productId={2} />);
    await screen.findByRole("textbox", { name: "Descripción *" });
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(
      await screen.findByText("Solo se puede modificar la revisión vigente."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Recargar" }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it("reports an error on a value the form does not show", async () => {
    vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.products, "saveRevision").mockRejectedValue(
      new ApiError(400, "Falta un valor obligatorio de Liga Nueva.", "values.99"),
    );
    render(<SheetEditor mode="edit" productId={2} />);
    await screen.findByRole("textbox", { name: "Descripción *" });
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(
      await screen.findByText("Falta un valor obligatorio de Liga Nueva."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recargar" })).toBeInTheDocument();
  });

  it("asks before dropping values outside the template", async () => {
    const extra = attribute(50, "Permeabilidad", "PHYSICAL_PROPERTIES", "NUMBER", "cdarcy");
    vi.spyOn(api.products, "get").mockResolvedValue({
      ...detail,
      revision: { ...current, values: [...current.values, value(extra, null, { text: "75" })] },
    });
    const save = vi.spyOn(api.products, "saveRevision").mockResolvedValue(current);
    render(<SheetEditor mode="edit" productId={2} />);
    await screen.findByRole("textbox", { name: "Descripción *" });
    expect(screen.getByText(/se quitarán de la Rev.2 al guardar/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(save).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Quitar y guardar" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.lastCall?.[2].values.some((item) => item.attributeId === 50)).toBe(false);
  });

  it("groups each series under its name and flags inactive options", async () => {
    vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.attributes, "list").mockResolvedValue(
      pageOf([
        {
          ...ligaAttribute,
          options: [{ id: 20, value: "hidráulica", position: 0, isActive: false }],
        },
      ]),
    );
    render(<SheetEditor mode="edit" productId={2} />);
    const group = await screen.findByRole("group", {
      name: "Módulo resistencia a la compresión en frío (N/mm²)",
    });
    expect(within(group).getByRole("button", { name: "Agregar temperatura" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Descripción *" })).toHaveAttribute(
      "aria-required",
      "true",
    );
    expect(
      screen.getByText("La opción seleccionada está inactiva; elija otra."),
    ).toBeInTheDocument();
  });

  it("shows a missing product without offering to retry", async () => {
    vi.spyOn(api.products, "get").mockRejectedValue(new ApiError(404, "El producto no existe."));
    vi.spyOn(api.products, "revisions").mockResolvedValue([]);
    render(<SheetView actor={master} productId={99} />);
    expect(await screen.findByText("El producto no existe")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("does not carry a failed revision into the next one", async () => {
    vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.products, "revisions").mockResolvedValue([
      { ...revision(2, []), isCurrent: true },
      { ...revision(1, []), isCurrent: false },
      { ...revision(1, []), id: 9, number: 0, date: "2020-01-01", isCurrent: false },
    ]);
    vi.spyOn(api.products, "revision").mockImplementation((_, number) =>
      number === 1
        ? Promise.reject(new ApiError(503, "Sin conexión."))
        : new Promise(() => {}),
    );
    render(<SheetView actor={master} productId={2} />);
    const select = await screen.findByRole("combobox", { name: "Revisión" });
    await screen.findByRole("option", { name: "Rev.1 · 11/05/2021" });
    await userEvent.selectOptions(select, "Rev.1 · 11/05/2021");
    expect(await screen.findByText("No se pudo cargar la revisión")).toBeInTheDocument();
    await userEvent.selectOptions(select, "Rev.0 · 01/01/2020");
    expect(await screen.findByText("Cargando revisión…")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo cargar la revisión")).not.toBeInTheDocument();
  });

  it("checks series temperatures", () => {
    const rows = [row(compresion, 0)];
    const empty = { text: "", optionId: "", condition: "", points: [] };
    expect(
      buildValues(rows, {
        5: {
          ...empty,
          points: [
            { key: 1, temperature: "", text: "71" },
            { key: 2, temperature: "", text: "72" },
          ],
        },
      }),
    ).toEqual({ errors: { "values.5": "Cada temperatura de ensayo puede aparecer una sola vez." } });
    expect(
      buildValues(rows, {
        5: { ...empty, points: [{ key: 1, temperature: "6000", text: "71" }] },
      }),
    ).toEqual({ errors: { "values.5": "La temperatura debe estar entre -273 y 5000 °C." } });
  });
});

describe("ProductClassification", () => {
  beforeEach(() => {
    vi.spyOn(api.products, "get").mockResolvedValue(detail);
    vi.spyOn(api.products, "revisions").mockResolvedValue([
      { ...revision(2, []), isCurrent: true },
    ]);
  });

  it("shows the tags grouped by dimension, read-only for employees", async () => {
    render(<SheetView actor={employee} productId={2} />);
    const section = await screen.findByRole("region", { name: "Clasificación" });
    expect(within(section).getByText("Aplicación o equipo:")).toBeInTheDocument();
    expect(
      within(section).getByText("Reparaciones y mantenimiento"),
    ).toBeInTheDocument();
    // Tags take their dimension's color, the same as in the selector.
    expect(
      within(section).getByText("Reparaciones y mantenimiento"),
    ).toHaveClass(...dimensionTone(2).split(" "));
    expect(within(section).getByText("Quemadores (inactiva)")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Editar clasificación" }),
    ).not.toBeInTheDocument();
  });

  it("saves the chosen tags and keeps assigned inactive ones", async () => {
    const setTags = vi.spyOn(api.products, "setTags").mockResolvedValue({
      ...detail,
      tags: [
        {
          dimension: { id: 1, name: "Industria", isActive: true },
          tags: [{ id: 10, name: "Siderurgia", isActive: true }],
        },
      ],
    });
    render(<SheetView actor={master} productId={2} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar clasificación" }),
    );
    const dialog = await screen.findByRole("dialog");
    const assignedInactive = await within(dialog).findByRole("checkbox", {
      name: "Quemadores (inactiva)",
    });
    expect(assignedInactive).toBeChecked();
    // Inactive tags that the product lacks are not offered.
    expect(
      within(dialog).queryByRole("checkbox", { name: /Calderas/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Siderurgia" }));
    await userEvent.click(assignedInactive);
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Reparaciones y mantenimiento" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(setTags).toHaveBeenCalledWith(2, [10]);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const section = screen.getByRole("region", { name: "Clasificación" });
    expect(within(section).getByText("Siderurgia")).toBeInTheDocument();
  });

  it("still closes when the tags fail to load", async () => {
    vi.mocked(api.tags.list).mockRejectedValue(new ApiError(503, "Sin conexión."));
    render(<SheetView actor={master} productId={2} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar clasificación" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("No se pudieron cargar las etiquetas"),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Guardar" })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("keeps a chosen tag that was deactivated visible so it can be unticked", async () => {
    const setTags = vi
      .spyOn(api.products, "setTags")
      .mockRejectedValueOnce(
        new ApiError(400, "No se pueden asignar etiquetas inactivas.", "tagIds"),
      )
      .mockResolvedValueOnce(detail);
    render(<SheetView actor={master} productId={2} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar clasificación" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      await within(dialog).findByRole("checkbox", { name: "Vidrio" }),
    );
    // Vidrio is deactivated by someone else before saving.
    vi.mocked(api.tags.list).mockResolvedValue([
      {
        ...dimensions[0],
        tags: [dimensions[0].tags[0], { ...dimensions[0].tags[1], isActive: false }],
      },
      dimensions[1],
    ]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    const vidrio = await within(dialog).findByRole("checkbox", {
      name: "Vidrio (inactiva)",
    });
    expect(vidrio).toBeChecked();
    await userEvent.click(vidrio);
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(setTags).toHaveBeenLastCalledWith(2, [30, 31]);
  });

  it("shows why the tags could not be saved", async () => {
    vi.spyOn(api.products, "setTags").mockRejectedValue(
      new ApiError(400, "No se pueden asignar etiquetas inactivas.", "tagIds"),
    );
    render(<SheetView actor={master} productId={2} />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar clasificación" }),
    );
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByRole("checkbox", { name: "Vidrio" });
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Vidrio" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(
      await within(dialog).findByText("No se pueden asignar etiquetas inactivas."),
    ).toBeInTheDocument();
    expect(api.tags.list).toHaveBeenCalledTimes(2);
  });
});

describe("SheetContent", () => {
  it("gives series tables and long or multi-line texts a whole row", () => {
    const long = "Hormigón refractario de alta alúmina ".repeat(3);
    render(
      <SheetContent
        values={[
          value(descripcion, 0, { text: long }),
          value(liga, 1, { option: { id: 20, value: "hidráulica" } }),
          value(variacion, 2, { text: "-0.2" }),
          value(granulometria, 3, { text: "0 - 6\n6 - 10" }),
          current.values[4],
        ]}
      />,
    );
    const item = (text: string | RegExp) =>
      screen.getByText(text).closest("div[class*='border-b']");
    expect(item(long.trim())).toHaveAttribute("data-full-row");
    expect(item(/6 - 10/)).toHaveAttribute("data-full-row");
    expect(item("hidráulica")).not.toHaveAttribute("data-full-row");
    expect(item("-0.2")).not.toHaveAttribute("data-full-row");
    const series = screen.getByRole("table", {
      name: "Módulo resistencia a la compresión en frío",
    });
    expect(series.closest("[data-full-row]")).not.toBeNull();
  });

  it("puts temperatures, and only them, on the thermal scale", () => {
    const cocido = attribute(7, "Cocido a", "HEADER", "NUMBER", "ºC");
    const maxima = attribute(8, "Temperatura máxima de uso continuo", "PHYSICAL_PROPERTIES", "NUMBER", "ºC");
    const calor = attribute(9, "Calor específico medio", "PHYSICAL_PROPERTIES", "NUMBER", "cal/g/ºC");
    render(
      <SheetContent
        values={[
          value(cocido, 0, { text: "1500 - 1600", qualifier: "RANGE", minValue: "1500", maxValue: "1600" }),
          value(maxima, 1, { text: "1870", qualifier: "EQ", minValue: "1870", maxValue: "1870" }),
          value(calor, 2, { text: "0.25", qualifier: "EQ", minValue: "0.25", maxValue: "0.25" }),
        ]}
      />,
    );
    const scales = screen.getAllByRole("img");
    expect(scales.map((scale) => scale.getAttribute("aria-label"))).toEqual([
      "Escala térmica: 1500 a 1600 °C",
      "Escala térmica: 1870 °C de 2000 °C",
    ]);
    // The value reads naturally, with the degree sign.
    expect(screen.getByText("Temperatura máxima de uso continuo").nextElementSibling).toHaveTextContent(
      /^1870\s°C/,
    );
  });
});
