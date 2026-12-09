import { describe, expect, it } from "vitest";

import type { SelectorFacets } from "@/lib/api/types";
import {
  buildRequest,
  cleanDraft,
  EMPTY_FILTERS,
  fromQuery,
  hasFilters,
  numericErrors,
  pagingFromQuery,
  parseBound,
  prune,
  removeInvalid,
  scopeKey,
  scopeRequest,
  THOUSANDS_ERROR,
  toPagedQuery,
  toQuery,
  type SelectorFilters,
} from "./selector-filters";

describe("paged query string", () => {
  const parse = (query: string) =>
    Object.fromEntries(new URLSearchParams(query));

  it("round-trips the page and its size with the filters", () => {
    const value = filters({ tagIds: [22] });
    const paging = { page: 2, pageSize: 50 } as const;
    const query = toPagedQuery(value, paging);
    expect(query).toBe("tags=22&page=2&pageSize=50");
    expect(fromQuery(parse(query))).toEqual(value);
    expect(pagingFromQuery(parse(query))).toEqual(paging);
  });

  it("leaves the defaults out", () => {
    expect(toPagedQuery(EMPTY_FILTERS, { page: 1, pageSize: 20 })).toBe("");
    expect(toPagedQuery(EMPTY_FILTERS, { page: 1, pageSize: 100 })).toBe(
      "pageSize=100",
    );
    expect(pagingFromQuery({})).toEqual({ page: 1, pageSize: 20 });
  });

  it("does not count the page as a filter", () => {
    const query = toPagedQuery(EMPTY_FILTERS, { page: 3, pageSize: 50 });
    expect(hasFilters(fromQuery(parse(query)))).toBe(false);
  });

  it.each([
    ["page", "0"],
    ["page", "-2"],
    ["page", "1.5"],
    ["page", "abc"],
    ["page", "1000001"],
    ["pageSize", "10"],
    ["pageSize", "200"],
    ["pageSize", "20.0"],
  ])("falls back to the default for %s=%s", (key, raw) => {
    expect(pagingFromQuery({ [key]: raw })).toEqual({ page: 1, pageSize: 20 });
  });

  it("keeps a valid part when the other is invalid", () => {
    expect(pagingFromQuery({ page: "4", pageSize: "7" })).toEqual({
      page: 4,
      pageSize: 20,
    });
    expect(pagingFromQuery({ page: ["2", "5"], pageSize: "100" })).toEqual({
      page: 2,
      pageSize: 100,
    });
  });
});

const filters = (changes: Partial<SelectorFilters>): SelectorFilters => ({
  ...EMPTY_FILTERS,
  ...changes,
});

describe("parseBound", () => {
  it.each([
    ["1600", 1600],
    ["  2,9 ", 2.9],
    ["-0.2", -0.2],
    [".5", 0.5],
    ["", null],
  ])("reads %j", (text, value) => {
    expect(parseBound(text)).toEqual({ ok: true, value });
  });

  it.each(["abc", "1.2.3", "16 00", "1e3", "--"])("rejects %j", (text) => {
    expect(parseBound(text)).toEqual({ ok: false, error: "Ingrese un número." });
  });

  it.each(["1.600", "-2.500", "1.234.567"])(
    "refuses the thousands separator in %j",
    (text) => {
      expect(parseBound(text)).toEqual({ ok: false, error: THOUSANDS_ERROR });
    },
  );

  it("keeps dot decimals that are not thousands", () => {
    expect(parseBound("2.90")).toEqual({ ok: true, value: 2.9 });
    expect(parseBound("1.5")).toEqual({ ok: true, value: 1.5 });
    expect(parseBound("1600.5")).toEqual({ ok: true, value: 1600.5 });
  });

  it("rejects numbers beyond the sheet columns", () => {
    expect(parseBound("99999999999")).toEqual({
      ok: false,
      error: "El número es demasiado grande.",
    });
  });
});

describe("numericErrors", () => {
  it("reports reversed bounds on the maximum", () => {
    expect(numericErrors({ min: "10", max: "2" })).toEqual({
      max: "El máximo no puede ser menor que el mínimo.",
    });
    expect(numericErrors({ min: "2", max: "2" })).toEqual({});
  });
});

describe("buildRequest", () => {
  it("sends nothing for empty filters", () => {
    expect(buildRequest(EMPTY_FILTERS)).toEqual({});
  });

  it("sends every valid selection", () => {
    expect(
      buildRequest(
        filters({
          search: "  carbo ",
          sectorId: 2,
          categoryId: 9,
          // Two tags of one dimension: the API ORs them.
          tagIds: [6, 7],
          options: { 3: [1, 2], 5: [] },
          numeric: {
            19: { min: "1600", max: "" },
            17: { min: "", max: "2,5" },
            29: { min: "", max: "" },
          },
        }),
      ),
    ).toEqual({
      search: "carbo",
      sectorIds: [2],
      categoryIds: [9],
      tagIds: [6, 7],
      numeric: [
        { attributeId: 17, max: 2.5 },
        { attributeId: 19, min: 1600 },
      ],
      options: [{ attributeId: 3, optionIds: [1, 2] }],
    });
  });

  it("leaves out invalid numeric filters", () => {
    expect(
      buildRequest(
        filters({
          numeric: {
            19: { min: "abc", max: "" },
            17: { min: "5", max: "1" },
          },
        }),
      ),
    ).toEqual({});
  });

  it("strips attribute filters for the scope probe", () => {
    const request = buildRequest(
      filters({
        sectorId: 3,
        tagIds: [6],
        options: { 3: [1] },
        numeric: { 19: { min: "1", max: "" } },
      }),
    );
    expect(scopeRequest(request)).toEqual({
      sectorIds: [3],
      tagIds: [6],
      page: 1,
      pageSize: 20,
    });
  });

  it("asks the scope probe for the first, smallest page", () => {
    const request = { sectorIds: [3], page: 4, pageSize: 100 };
    expect(scopeRequest(request)).toEqual({
      sectorIds: [3],
      page: 1,
      pageSize: 20,
    });
  });
});

describe("prune", () => {
  const facets: SelectorFacets = {
    tags: [
      {
        dimension: { id: 1, name: "Industria" },
        tags: [{ id: 6, name: "Petroquímica", count: 1, selected: true }],
      },
    ],
    options: [
      {
        attribute: { id: 3, name: "Liga" },
        options: [{ id: 2, value: "hidráulica", count: 1, selected: false }],
      },
    ],
    numeric: [
      {
        attribute: { id: 19, name: "Temperatura", unit: "ºC" },
        min: 1700,
        max: 1700,
        count: 1,
        missing: 0,
      },
    ],
  };

  it("drops what the facets no longer offer", () => {
    expect(
      prune(
        filters({
          sectorId: 3,
          tagIds: [6, 99],
          options: { 3: [1, 2], 30: [4] },
          numeric: {
            19: { min: "1600", max: "" },
            4: { min: "1000", max: "" },
          },
        }),
        facets,
      ),
    ).toEqual(
      filters({
        sectorId: 3,
        tagIds: [6],
        options: { 3: [2] },
        numeric: { 19: { min: "1600", max: "" } },
      }),
    );
  });

  it("drops an option filter left without options", () => {
    expect(prune(filters({ options: { 3: [1] } }), facets).options).toEqual(
      {},
    );
  });
});

describe("removeInvalid", () => {
  const current = filters({
    search: "carbo",
    sectorId: 2,
    categoryId: 9,
    tagIds: [6],
    options: { 3: [1], 5: [2] },
    numeric: { 19: { min: "1600", max: "" }, 4: { min: "1", max: "" } },
  });
  const sent = buildRequest(current);

  it.each([
    ["sectorIds", { sectorId: null, categoryId: null }],
    ["categoryIds", { categoryId: null }],
    ["tagIds", { tagIds: [] }],
  ])("resets the selection of %s", (field, changes) => {
    expect(removeInvalid(current, sent, field)).toEqual({
      ...current,
      ...changes,
    });
  });

  it("removes the filter at the reported position", () => {
    // Sent in attribute order: numeric 4 then 19; options 3 then 5.
    expect(removeInvalid(current, sent, "numeric.1.attributeId").numeric).toEqual(
      { 4: { min: "1", max: "" } },
    );
    expect(removeInvalid(current, sent, "numeric.0").numeric).toEqual({
      19: { min: "1600", max: "" },
    });
    expect(removeInvalid(current, sent, "options.1.optionIds").options).toEqual(
      { 3: [1] },
    );
  });

  it("clears every filter, the search too, for an unknown field", () => {
    // The search itself may be what the API refused.
    expect(removeInvalid(current, sent, undefined)).toEqual(EMPTY_FILTERS);
    expect(removeInvalid(current, sent, "search")).toEqual(EMPTY_FILTERS);
  });
});

describe("query string", () => {
  it("round-trips the filters", () => {
    const value = filters({
      search: "carbo",
      sectorId: 2,
      categoryId: 9,
      tagIds: [6, 7],
      options: { 3: [1, 2] },
      numeric: { 19: { min: "1600", max: "" }, 17: { min: "", max: "2,5" } },
    });
    const query = toQuery(value);
    expect(query).toBe(
      "q=carbo&sector=2&category=9&tags=6%2C7&opt=3%3A1%2C2&num=17%3A%3A2%2C5%3B19%3A1600%3A",
    );
    expect(fromQuery(Object.fromEntries(new URLSearchParams(query)))).toEqual(
      value,
    );
  });

  it("keeps the URL separators out of numeric drafts", () => {
    expect(cleanDraft("16:00;")).toBe("1600");
    const value = filters({ numeric: { 19: { min: "1:6", max: ";2" } } });
    const query = toQuery(value);
    expect(fromQuery(Object.fromEntries(new URLSearchParams(query)))).toEqual(
      filters({ numeric: { 19: { min: "16", max: "2" } } }),
    );
  });

  it("ignores malformed parts", () => {
    expect(
      fromQuery({
        sector: "x",
        category: "0",
        tags: "6,a,6,-1",
        opt: "3:;b:1;4:2",
        num: "19::;x:1:2;17:1:",
        q: ["first", "second"],
      }),
    ).toEqual(
      filters({
        search: "first",
        tagIds: [6],
        options: { 4: [2] },
        numeric: { 17: { min: "1", max: "" } },
      }),
    );
  });

  it("knows when filters are applied", () => {
    expect(hasFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasFilters(filters({ search: "  " }))).toBe(false);
    expect(hasFilters(filters({ numeric: { 1: { min: "", max: "" } } }))).toBe(
      false,
    );
    expect(hasFilters(filters({ tagIds: [1] }))).toBe(true);
  });

  it("keys the scope by sector and category", () => {
    expect(scopeKey(filters({ sectorId: 2 }))).toBe("2|");
    expect(scopeKey(filters({ tagIds: [1] }))).toBe("|");
  });
});
