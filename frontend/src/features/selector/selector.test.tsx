import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api/client";
import type {
  Category,
  Page,
  Sector,
  SelectorFacets,
  SelectorItem,
  SelectorResult,
  SelectorSearchInput,
} from "@/lib/api/types";
import {
  EMPTY_FILTERS,
  type SelectorFilters,
  type SelectorPaging,
} from "./selector-filters";
import { SelectorView } from "./selector-view";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const audit = {
  isActive: true,
  createdAt: "2026-12-07T12:00:00.000Z",
  updatedAt: "2026-12-07T12:00:00.000Z",
  creator: null,
  updater: null,
};
const aglomerados: Sector = { id: 2, name: "Terminados Aglomerados", ...audit };
const monoliticos: Sector = { id: 3, name: "Terminados Monolíticos", ...audit };
const altaAlumina: Category = {
  id: 9,
  name: "Alta Alúmina",
  sector: { id: 2, name: aglomerados.name },
  ...audit,
};
const pageOf = <T,>(items: T[]): Page<T> => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 100,
});

const TEMPERATURE = 19;
const FIRED_AT = 4;
const BOND = 3;

const facets: SelectorFacets = {
  tags: [
    {
      dimension: { id: 1, name: "Industria" },
      tags: [
        { id: 6, name: "Petroquímica y refinería", count: 1, selected: false },
        { id: 7, name: "Siderurgia", count: 0, selected: false },
        { id: 8, name: "Vidrio", count: 2, selected: false },
      ],
    },
    {
      dimension: { id: 3, name: "Atmósfera" },
      tags: [{ id: 24, name: "Reductora", count: 1, selected: false }],
    },
  ],
  options: [
    {
      attribute: { id: BOND, name: "Liga" },
      options: [
        { id: 1, value: "cerámica", count: 1, selected: false },
        { id: 2, value: "hidráulica", count: 0, selected: false },
      ],
    },
  ],
  numeric: [
    {
      attribute: { id: FIRED_AT, name: "Cocido a", unit: "ºC" },
      min: 1450,
      max: 1450,
      count: 1,
      missing: 1,
    },
    {
      attribute: {
        id: TEMPERATURE,
        name: "Temperatura máxima de uso continuo",
        unit: "ºC",
      },
      min: 1700,
      max: 1870,
      count: 2,
      missing: 1,
    },
  ],
};

const carboxite: SelectorItem = {
  id: 1,
  name: "CARBOXITE 101 # 8060/56B",
  code: "A023",
  sector: { id: 2, name: aglomerados.name },
  category: { id: 9, name: "Alta Alúmina" },
  currentRevision: { number: 5, date: "2014-08-29" },
  values: [],
  tags: [{ id: 6, name: "Petroquímica y refinería", dimensionId: 1 }],
};

const result = (changes: Partial<SelectorResult> = {}): SelectorResult => ({
  items: [carboxite],
  total: 1,
  facets,
  excludedForMissingData: [],
  page: 1,
  pageSize: 20,
  ...changes,
});

/** Requests sent to the selector, in order. */
const requests = () =>
  vi
    .mocked(api.selector.search)
    .mock.calls.map(([input]) => input as SelectorSearchInput);

/** Filters sent to the selector, in order, without the page. */
const bodies = () =>
  requests().map((input) => {
    const filters = { ...input };
    delete filters.page;
    delete filters.pageSize;
    return filters;
  });

/** Page and size of the requests, in order. */
const pages = () =>
  requests().map(({ page, pageSize }) => ({ page, pageSize }));

/** 45 matching products; the mock answers the page requested. */
const TOTAL = 45;
function answerPages(facetsFor: (input: SelectorSearchInput) => SelectorFacets = () => facets) {
  vi.mocked(api.selector.search).mockImplementation((input) => {
    const page = input.page ?? 1;
    const pageSize = input.pageSize ?? 20;
    const first = (page - 1) * pageSize + 1;
    const last = Math.min(page * pageSize, TOTAL);
    const items = Array.from(
      { length: Math.max(0, last - first + 1) },
      (_v, index): SelectorItem => ({
        ...carboxite,
        id: first + index,
        name: `Producto ${first + index}`,
      }),
    );
    return Promise.resolve(
      result({ items, total: TOTAL, page, pageSize, facets: facetsFor(input) }),
    );
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The header of a folded group of the panel. */
const findSummary = (name: string) =>
  screen.findByText(
    (_, element) =>
      element?.tagName === "SUMMARY" &&
      (element.textContent ?? "").startsWith(name),
  );

async function openGroup(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await findSummary(name));
}

function renderView(
  initialFilters: SelectorFilters = EMPTY_FILTERS,
  initialPaging?: SelectorPaging,
) {
  return render(
    <SelectorView
      initialFilters={initialFilters}
      initialPaging={initialPaging}
    />,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/catalogo/selector");
  vi.spyOn(api.sectors, "list").mockResolvedValue(
    pageOf([aglomerados, monoliticos]),
  );
  vi.spyOn(api.categories, "list").mockResolvedValue(pageOf([altaAlumina]));
  vi.spyOn(api.selector, "search").mockResolvedValue(result());
});

describe("SelectorView", () => {
  it("colors each tag by its dimension and names the dimension", async () => {
    renderView();
    const groups = await screen.findByRole("group", { name: "Clasificación" });
    // Tags are grouped under a visible dimension label.
    const industry = within(groups).getByRole("list", { name: "Industria" });
    const tag = within(industry).getByText("Petroquímica y refinería");
    // The first dimension's color.
    expect(tag).toHaveClass("bg-sky-50");
    expect(tag).toHaveAttribute(
      "title",
      "Industria: Petroquímica y refinería",
    );
  });

  it("renders the facets with their counts", async () => {
    const user = userEvent.setup();
    renderView();
    const panel = screen.getByRole("complementary", {
      name: "Filtros del selector",
    });
    await openGroup(user, "Industria");
    await openGroup(user, "Liga");
    const industry = await within(panel).findByRole("group", {
      name: "Industria",
    });
    expect(
      within(industry).getByRole("checkbox", { name: /Petroquímica/ }),
    ).toBeEnabled();
    // A choice that gives no product cannot be taken.
    expect(
      within(industry).getByRole("checkbox", { name: /Siderurgia/ }),
    ).toBeDisabled();
    expect(industry).toHaveTextContent("Vidrio2 productos");
    const zero = within(industry).getByRole("checkbox", { name: /Siderurgia/ });
    expect(zero).toHaveAccessibleDescription(
      "Sin productos con los filtros actuales",
    );
    const bond = within(panel).getByRole("group", { name: "Liga" });
    expect(within(bond).getByRole("checkbox", { name: /hidráulica/ })).toBeDisabled();
    expect(screen.getByText("1 producto cumple con los filtros.")).toBeVisible();
    const link = screen.getByRole("link", { name: carboxite.name });
    expect(link).toHaveAttribute("href", "/catalogo/productos/1");
    expect(screen.getByText(/Rev\.5 · 29\/08\/2014/)).toBeInTheDocument();
  });

  it("puts the working temperature first", async () => {
    renderView();
    const temperature = await screen.findByLabelText("Temperatura de trabajo");
    const fieldset = temperature.closest("fieldset")!;
    expect(fieldset).toHaveTextContent("Temperatura máxima de uso continuo");
    expect(fieldset).toHaveTextContent(
      "Disponible: 1700 – 1870 °C · 1 sin dato",
    );
    // A temperature also shows its range on the thermal scale.
    expect(
      within(fieldset).getByRole("img", {
        name: "Rango disponible: 1700 a 1870 °C",
      }),
    ).toBeInTheDocument();
    // The other properties come after the option and tag facets.
    const fired = screen.getByText("Cocido a").closest("fieldset")!;
    expect(
      temperature.compareDocumentPosition(fired) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("Otras propiedades (1)")).toBeInTheDocument();
  });

  it("sends tags of one dimension together", async () => {
    const user = userEvent.setup();
    renderView();
    await openGroup(user, "Industria");
    await user.click(
      await screen.findByRole("checkbox", { name: /Petroquímica/ }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Vidrio/ }));
    await waitFor(() =>
      expect(bodies().at(-1)).toEqual({ tagIds: [6, 8] }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Petroquímica/ }));
    await waitFor(() => expect(bodies().at(-1)).toEqual({ tagIds: [8] }));
    expect(window.location.search).toBe("?tags=8");
  });

  it("waits for a pause in typing before searching", async () => {
    const user = userEvent.setup();
    renderView();
    const temperature = await screen.findByLabelText("Temperatura de trabajo");
    await waitFor(() => expect(bodies()).toHaveLength(1));
    await user.type(temperature, "1600");
    await waitFor(() =>
      expect(bodies().at(-1)).toEqual({
        numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
      }),
    );
    // One search for the whole number, none for "1", "16" or "160".
    expect(bodies()).toHaveLength(2);
  });

  it("shows invalid numbers inline and does not send them", async () => {
    const user = userEvent.setup();
    renderView();
    const temperature = await screen.findByLabelText("Temperatura de trabajo");
    await user.type(temperature, "abc");
    expect(await screen.findByText("Ingrese un número.")).toBeVisible();
    expect(temperature).toHaveAttribute("aria-invalid", "true");
    await user.clear(temperature);
    await user.type(temperature, "1900");
    const fieldset = temperature.closest("fieldset")!;
    await user.type(within(fieldset).getByLabelText("Máximo"), "1800");
    expect(
      await screen.findByText("El máximo no puede ser menor que el mínimo."),
    ).toBeVisible();
    await new Promise((done) => setTimeout(done, 400));
    expect(bodies().every((body) => body.numeric === undefined)).toBe(true);
  });

  it("ignores a response that arrives after a newer one", async () => {
    const slow = deferred<SelectorResult>();
    const fast = deferred<SelectorResult>();
    const user = userEvent.setup();
    vi.mocked(api.selector.search)
      .mockResolvedValueOnce(result())
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);
    renderView();
    await openGroup(user, "Industria");
    await user.click(
      await screen.findByRole("checkbox", { name: /Petroquímica/ }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Vidrio/ }));
    fast.resolve(result({ items: [], total: 0 }));
    expect(
      await screen.findByText("0 productos cumplen con los filtros."),
    ).toBeVisible();
    slow.resolve(result({ total: 1 }));
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.getByText("0 productos cumplen con los filtros.")).toBeVisible();
  });

  it("drops filters that the new sector does not offer", async () => {
    const user = userEvent.setup();
    const monoliticFacets: SelectorFacets = {
      ...facets,
      options: [],
      numeric: [facets.numeric[1]!],
    };
    vi.mocked(api.selector.search).mockImplementation((input) =>
      Promise.resolve(
        result({
          facets: input.sectorIds?.[0] === 3 ? monoliticFacets : facets,
        }),
      ),
    );
    renderView({
      ...EMPTY_FILTERS,
      options: { [BOND]: [1] },
      numeric: {
        [FIRED_AT]: { min: "1000", max: "" },
        [TEMPERATURE]: { min: "1600", max: "" },
      },
    });
    await screen.findByLabelText("Temperatura de trabajo");
    const sector = screen.getByLabelText("Sector");
    await waitFor(() => expect(sector).toBeEnabled());
    vi.mocked(api.selector.search).mockClear();
    await user.selectOptions(sector, String(monoliticos.id));
    await waitFor(() => expect(bodies()).toHaveLength(2));
    // The facets of the new scope first, then the search with what is left.
    expect(bodies()).toEqual([
      { sectorIds: [3] },
      {
        sectorIds: [3],
        numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
      },
    ]);
    expect(screen.queryByText("Liga")).not.toBeInTheDocument();
  });

  it("keeps the other properties open while typing", async () => {
    const user = userEvent.setup();
    renderView();
    const summary = await screen.findByText("Otras propiedades (1)");
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    await user.click(summary);
    expect(details).toHaveAttribute("open");
    const fired = within(details).getByLabelText("Mínimo");
    await user.type(fired, "1000");
    await waitFor(() =>
      expect(bodies().at(-1)).toEqual({
        numeric: [{ attributeId: FIRED_AT, min: 1000 }],
      }),
    );
    await user.clear(fired);
    await waitFor(() => expect(bodies().at(-1)).toEqual({}));
    // Emptying the filter does not fold the section away.
    expect(details).toHaveAttribute("open");
  });

  it("opens the other properties when they arrive in use", async () => {
    renderView({
      ...EMPTY_FILTERS,
      numeric: { [FIRED_AT]: { min: "1000", max: "" } },
    });
    const summary = await screen.findByText("Otras propiedades (1)");
    expect(summary.closest("details")).toHaveAttribute("open");
  });

  it("folds the choice groups until they are used", async () => {
    const user = userEvent.setup();
    renderView();
    const industry = await findSummary("Industria");
    expect(industry.closest("details")).not.toHaveAttribute("open");
    expect(industry).toHaveTextContent(/^Industria$/);
    await user.click(industry);
    expect(industry.closest("details")).toHaveAttribute("open");
    await user.click(screen.getByRole("checkbox", { name: /Vidrio/ }));
    // The header tells how many are chosen, also to screen readers.
    expect(industry).toHaveTextContent("Industria (1), 1 elegida");
    await user.click(screen.getByRole("checkbox", { name: /Petroquímica/ }));
    expect(industry).toHaveTextContent("Industria (2), 2 elegidas");
    // Unchoosing everything does not fold the group away.
    await user.click(screen.getByRole("checkbox", { name: /Vidrio/ }));
    await user.click(screen.getByRole("checkbox", { name: /Petroquímica/ }));
    expect(industry).toHaveTextContent(/^Industria$/);
    expect(industry.closest("details")).toHaveAttribute("open");
  });

  it("opens the choice groups that arrive in use", async () => {
    renderView({ ...EMPTY_FILTERS, tagIds: [24], options: { [BOND]: [1] } });
    const atmosphere = await findSummary("Atmósfera");
    expect(atmosphere.closest("details")).toHaveAttribute("open");
    expect(atmosphere).toHaveTextContent("Atmósfera (1)");
    expect((await findSummary("Liga")).closest("details")).toHaveAttribute(
      "open",
    );
    expect(
      (await findSummary("Industria")).closest("details"),
    ).not.toHaveAttribute("open");
    // Searching, sector and category are never folded.
    expect(screen.getByLabelText("Buscar").closest("details")).toBeNull();
    expect(screen.getByLabelText("Sector").closest("details")).toBeNull();
  });

  it("refuses thousands separators inline", async () => {
    const user = userEvent.setup();
    renderView();
    const temperature = await screen.findByLabelText("Temperatura de trabajo");
    await user.type(temperature, "1.600");
    expect(
      await screen.findByText("Use coma para decimales, sin puntos de miles."),
    ).toBeVisible();
    await new Promise((done) => setTimeout(done, 400));
    expect(bodies().every((body) => body.numeric === undefined)).toBe(true);
  });

  it("drops URL separators while typing a bound", async () => {
    const user = userEvent.setup();
    renderView();
    const temperature = await screen.findByLabelText("Temperatura de trabajo");
    await user.type(temperature, "16:0;0");
    expect(temperature).toHaveValue("1600");
    await waitFor(() => expect(window.location.search).toBe("?num=19%3A1600%3A"));
  });

  it("caps the search at the API limit", async () => {
    renderView();
    expect(await screen.findByLabelText("Buscar")).toHaveAttribute(
      "maxLength",
      "100",
    );
  });

  it("starts over when the API refuses without naming a field", async () => {
    const user = userEvent.setup();
    vi.mocked(api.selector.search)
      .mockRejectedValueOnce(
        new ApiError(400, "Los datos enviados no son válidos.", undefined, [
          "search must be shorter",
        ]),
      )
      .mockResolvedValue(result());
    renderView({ ...EMPTY_FILTERS, search: "carbo", tagIds: [6] });
    await user.click(await screen.findByRole("button", { name: "Recargar" }));
    await waitFor(() => expect(bodies().at(-1)).toEqual({}));
    expect(screen.getByLabelText("Buscar")).toHaveValue("");
  });

  it("marks the results of an earlier search after a failure", async () => {
    const user = userEvent.setup();
    renderView();
    await screen.findByText("1 producto cumple con los filtros.");
    vi.mocked(api.selector.search).mockRejectedValueOnce(
      new ApiError(0, "Sin conexión."),
    );
    await openGroup(user, "Industria");
    await user.click(screen.getByRole("checkbox", { name: /Petroquímica/ }));
    expect(await screen.findByText("No se pudo buscar productos")).toBeVisible();
    const note = screen.getByText(/Resultados de la búsqueda anterior/);
    expect(note).not.toHaveAttribute("role");
    expect(note.parentElement).toHaveAttribute("data-stale", "true");
  });

  it("links to the results for small screens", async () => {
    renderView();
    expect(
      await screen.findByRole("link", { name: "Ver resultados (1)" }),
    ).toHaveAttribute("href", "#selector-results");
  });

  it("recovers from a selection that is no longer valid", async () => {
    const user = userEvent.setup();
    vi.mocked(api.selector.search)
      .mockRejectedValueOnce(
        new ApiError(
          400,
          "Alguna etiqueta del filtro no existe o está inactiva. Recargue la página.",
          "tagIds",
        ),
      )
      .mockResolvedValue(result());
    renderView({ ...EMPTY_FILTERS, search: "carbo", tagIds: [99] });
    expect(
      await screen.findByText("Algunos filtros ya no son válidos"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Recargar" }));
    await waitFor(() => expect(bodies().at(-1)).toEqual({ search: "carbo" }));
    expect(
      screen.queryByText("Algunos filtros ya no son válidos"),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when the search fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.selector.search)
      .mockRejectedValueOnce(new ApiError(0, "Sin conexión."))
      .mockResolvedValue(result());
    renderView();
    expect(await screen.findByText("No se pudo buscar productos")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByText("1 producto cumple con los filtros."),
    ).toBeVisible();
  });

  it("notes the products left out for missing data", async () => {
    vi.mocked(api.selector.search).mockResolvedValue(
      result({
        items: [
          {
            ...carboxite,
            values: [
              {
                attributeId: TEMPERATURE,
                text: "1870",
                option: null,
                qualifier: "EQ",
                min: "1870",
                max: "1870",
              },
            ],
          },
        ],
        excludedForMissingData: [{ attributeId: TEMPERATURE, count: 3 }],
      }),
    );
    renderView({
      ...EMPTY_FILTERS,
      numeric: { [TEMPERATURE]: { min: "1600", max: "" } },
    });
    expect(
      await screen.findByText(
        "3 productos quedaron afuera por no tener cargado Temperatura máxima de uso continuo.",
      ),
    ).toBeVisible();
    const card = screen.getByRole("article");
    expect(card).toHaveTextContent(
      "Temperatura máxima de uso continuo:1870 °C",
    );
    // The typed bound stands out over the available range.
    expect(
      screen.getByRole("img", {
        name: "Rango disponible: 1700 a 1870 °C; seleccionado: desde 1600 °C",
      }),
    ).toBeInTheDocument();
  });

  it("shows an empty state and clears the filters", async () => {
    const user = userEvent.setup();
    vi.mocked(api.selector.search).mockResolvedValue(
      result({ items: [], total: 0 }),
    );
    renderView({ ...EMPTY_FILTERS, tagIds: [6] });
    expect(
      await screen.findByText(
        "Ningún producto cumple con los filtros aplicados.",
      ),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    await waitFor(() => expect(bodies().at(-1)).toEqual({}));
    expect(await screen.findByText("Aún no hay productos.")).toBeVisible();
    expect(window.location.search).toBe("");
  });

  describe("pagination", () => {
    const pager = () => screen.getByRole("navigation", { name: "Paginación" });

    it("asks for the first 20 and tells which are shown", async () => {
      answerPages();
      renderView();
      expect(
        await screen.findByText(
          "45 productos cumplen con los filtros. Se muestran 1–20.",
        ),
      ).toBeVisible();
      expect(pages()).toEqual([{ page: 1, pageSize: 20 }]);
      expect(pager()).toHaveTextContent("Página 1 de 3");
      expect(screen.getAllByRole("article")).toHaveLength(20);
      const size = screen.getByLabelText("Por página");
      expect(
        within(size).getAllByRole("option").map((option) => option.textContent),
      ).toEqual(["20", "50", "100"]);
      expect(window.location.search).toBe("");
    });

    it("does not tell the range when every match fits", async () => {
      renderView();
      expect(
        await screen.findByText("1 producto cumple con los filtros."),
      ).toBeVisible();
      expect(screen.queryByText(/Se muestran/)).not.toBeInTheDocument();
      expect(pager()).toHaveTextContent("Página 1 de 1");
    });

    it("goes to the next page and back to the top of the results", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView();
      await screen.findByText(/Se muestran 1–20/);
      await user.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(
        await screen.findByText(
          "45 productos cumplen con los filtros. Se muestran 21–40.",
        ),
      ).toBeVisible();
      expect(pages().at(-1)).toEqual({ page: 2, pageSize: 20 });
      expect(pager()).toHaveTextContent("Página 2 de 3");
      expect(window.location.search).toBe("?page=2");
      expect(
        screen.getByRole("region", { name: "Resultados del selector" }),
      ).toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(await screen.findByText(/Se muestran 41–45\./)).toBeVisible();
      expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
    });

    it("goes back to the first page when the page size changes", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView(EMPTY_FILTERS, { page: 2, pageSize: 20 });
      await screen.findByText(/Se muestran 21–40/);
      await user.selectOptions(screen.getByLabelText("Por página"), "50");
      expect(
        await screen.findByText("45 productos cumplen con los filtros."),
      ).toBeVisible();
      expect(pages().at(-1)).toEqual({ page: 1, pageSize: 50 });
      expect(pager()).toHaveTextContent("Página 1 de 1");
      expect(window.location.search).toBe("?pageSize=50");
    });

    it("goes back to the first page when a filter changes", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView(EMPTY_FILTERS, { page: 3, pageSize: 20 });
      await screen.findByText(/Se muestran 41–45/);
      expect(window.location.search).toBe("?page=3");
      await openGroup(user, "Industria");
      await user.click(screen.getByRole("checkbox", { name: /Vidrio/ }));
      await waitFor(() =>
        expect(requests().at(-1)).toEqual({ tagIds: [8], page: 1, pageSize: 20 }),
      );
      await waitFor(() => expect(window.location.search).toBe("?tags=8"));
    });

    it("keeps the page size when a filter changes", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView(EMPTY_FILTERS, { page: 1, pageSize: 50 });
      await screen.findByText("45 productos cumplen con los filtros.");
      await user.type(screen.getByLabelText("Buscar"), "carbo");
      await waitFor(() =>
        expect(requests().at(-1)).toEqual({
          search: "carbo",
          page: 1,
          pageSize: 50,
        }),
      );
      await waitFor(() =>
        expect(window.location.search).toBe("?q=carbo&pageSize=50"),
      );
    });

    it("moves to the last page when the page is past the end", async () => {
      answerPages();
      renderView(EMPTY_FILTERS, { page: 9, pageSize: 20 });
      expect(await screen.findByText(/Se muestran 41–45/)).toBeVisible();
      expect(pages()).toEqual([
        { page: 9, pageSize: 20 },
        { page: 3, pageSize: 20 },
      ]);
      expect(window.location.search).toBe("?page=3");
    });

    it("settles on the first page when a page past the end has no matches", async () => {
      vi.mocked(api.selector.search).mockImplementation((input) =>
        Promise.resolve(
          result({ items: [], total: 0, page: input.page ?? 1, pageSize: 20 }),
        ),
      );
      renderView({ ...EMPTY_FILTERS, tagIds: [6] }, { page: 4, pageSize: 20 });
      expect(
        await screen.findByText(
          "Ningún producto cumple con los filtros aplicados.",
        ),
      ).toBeVisible();
      await new Promise((done) => setTimeout(done, 100));
      expect(pages()).toEqual([
        { page: 4, pageSize: 20 },
        { page: 1, pageSize: 20 },
      ]);
      expect(window.location.search).toBe("?tags=6");
    });

    it("keeps the linked page when the scope drops a filter", async () => {
      const monoliticFacets: SelectorFacets = {
        ...facets,
        options: [],
        numeric: [facets.numeric[1]!],
      };
      answerPages((input) =>
        input.sectorIds?.[0] === 3 ? monoliticFacets : facets,
      );
      renderView(
        {
          ...EMPTY_FILTERS,
          sectorId: 3,
          options: { [BOND]: [1] },
          numeric: { [TEMPERATURE]: { min: "1600", max: "" } },
        },
        { page: 3, pageSize: 20 },
      );
      expect(await screen.findByText(/Se muestran 41–45/)).toBeVisible();
      expect(requests()).toEqual([
        // The facet probe asks for the first, smallest page.
        { sectorIds: [3], page: 1, pageSize: 20 },
        {
          sectorIds: [3],
          numeric: [{ attributeId: TEMPERATURE, min: 1600 }],
          page: 3,
          pageSize: 20,
        },
      ]);
      expect(window.location.search).toBe(
        "?sector=3&num=19%3A1600%3A&page=3",
      );
    });

    it("sends a search still being typed instead of changing page", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView();
      await screen.findByText(/Se muestran 1–20/);
      await user.type(screen.getByLabelText("Buscar"), "carbo");
      // Within the pause the search waits for.
      await user.click(screen.getByRole("button", { name: "Siguiente" }));
      await waitFor(() =>
        expect(requests().at(-1)).toEqual({
          search: "carbo",
          page: 1,
          pageSize: 20,
        }),
      );
      await new Promise((done) => setTimeout(done, 400));
      expect(pages().slice(1)).toEqual([{ page: 1, pageSize: 20 }]);
      expect(window.location.search).toBe("?q=carbo");
    });

    it("ignores an older page that answers after a newer request", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView();
      await screen.findByText(/Se muestran 1–20/);
      const slow = deferred<SelectorResult>();
      const fast = deferred<SelectorResult>();
      vi.mocked(api.selector.search)
        .mockReturnValueOnce(slow.promise)
        .mockReturnValueOnce(fast.promise);
      // The pager waits while loading, but the page size does not.
      await user.click(screen.getByRole("button", { name: "Siguiente" }));
      await user.selectOptions(screen.getByLabelText("Por página"), "50");
      expect(pages().slice(-2)).toEqual([
        { page: 2, pageSize: 20 },
        { page: 1, pageSize: 50 },
      ]);
      fast.resolve(result({ total: TOTAL, page: 1, pageSize: 50 }));
      expect(
        await screen.findByText("45 productos cumplen con los filtros."),
      ).toBeVisible();
      slow.resolve(result({ total: TOTAL, page: 2, pageSize: 20 }));
      await new Promise((done) => setTimeout(done, 50));
      expect(
        screen.getByText("45 productos cumplen con los filtros."),
      ).toBeVisible();
      expect(screen.queryByText(/Se muestran/)).not.toBeInTheDocument();
      expect(pager()).toHaveTextContent("Página 1 de 1");
    });

    it("scrolls to the top of the results on a page change", async () => {
      const user = userEvent.setup();
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      try {
        answerPages();
        renderView();
        await screen.findByText(/Se muestran 1–20/);
        await user.click(screen.getByRole("button", { name: "Siguiente" }));
        expect(scroll).toHaveBeenCalledTimes(1);
        expect(scroll.mock.contexts[0]).toBe(
          screen.getByRole("region", { name: "Resultados del selector" }),
        );
        expect(scroll).toHaveBeenCalledWith({ block: "start" });
      } finally {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
      }
    });

    it("shows no paginator without results", async () => {
      vi.mocked(api.selector.search).mockResolvedValue(
        result({ items: [], total: 0 }),
      );
      renderView({ ...EMPTY_FILTERS, tagIds: [6] });
      expect(
        await screen.findByText(
          "Ningún producto cumple con los filtros aplicados.",
        ),
      ).toBeVisible();
      expect(
        screen.queryByRole("navigation", { name: "Paginación" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Por página")).not.toBeInTheDocument();
    });

    it("keeps the previous page visible while the next one loads", async () => {
      const user = userEvent.setup();
      answerPages();
      renderView();
      await screen.findByText(/Se muestran 1–20/);
      const next = deferred<SelectorResult>();
      vi.mocked(api.selector.search).mockReturnValueOnce(next.promise);
      await user.click(screen.getByRole("button", { name: "Siguiente" }));
      const list = screen.getByRole("list", { name: "Productos que cumplen" });
      expect(list.closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText("Producto 1")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
      next.resolve(result({ total: TOTAL, page: 2, pageSize: 20 }));
      await waitFor(() =>
        expect(list.closest("[aria-busy]")).toHaveAttribute(
          "aria-busy",
          "false",
        ),
      );
    });
  });
});
