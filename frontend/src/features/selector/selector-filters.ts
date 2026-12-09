import type {
  SelectorFacets,
  SelectorSearchInput,
} from "@/lib/api/types";

/**
 * Filters of the product selector as the advisor enters them. Pure on
 * purpose: the page reads them from the URL on the server, and the view
 * turns them into the request body.
 */

/** Bounds as typed, so a half-typed number is not lost. */
export interface NumericDraft {
  min: string;
  max: string;
}

export interface SelectorFilters {
  search: string;
  sectorId: number | null;
  categoryId: number | null;
  tagIds: number[];
  /** Selected options by attribute id. */
  options: Record<number, number[]>;
  /** Bounds by attribute id. */
  numeric: Record<number, NumericDraft>;
}

export const EMPTY_FILTERS: SelectorFilters = {
  search: "",
  sectorId: null,
  categoryId: null,
  tagIds: [],
  options: {},
  numeric: {},
};

/** Matches the DECIMAL(14,4) columns of the sheets. */
const MAX_MAGNITUDE = 9_999_999_999;
const NUMBER = /^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/;
/** "1.600" reads as 1.6 but usually means sixteen hundred, so it is refused. */
const THOUSANDS = /^[-+]?\d{1,3}(\.\d{3})+$/;

export const THOUSANDS_ERROR =
  "Use coma para decimales, sin puntos de miles.";

export type ParsedBound =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

/** "1600", "2,9", ".5" or empty for no bound. */
export function parseBound(text: string): ParsedBound {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { ok: true, value: null };
  }
  if (THOUSANDS.test(trimmed)) {
    return { ok: false, error: THOUSANDS_ERROR };
  }
  if (!NUMBER.test(trimmed)) {
    return { ok: false, error: "Ingrese un número." };
  }
  const value = Number(trimmed.replace(",", "."));
  if (Math.abs(value) > MAX_MAGNITUDE) {
    return { ok: false, error: "El número es demasiado grande." };
  }
  return { ok: true, value };
}

export interface NumericErrors {
  min?: string;
  max?: string;
}

/** Problems of one numeric filter; it is not sent while it has any. */
export function numericErrors(draft: NumericDraft): NumericErrors {
  const min = parseBound(draft.min);
  const max = parseBound(draft.max);
  const errors: NumericErrors = {};
  if (!min.ok) errors.min = min.error;
  if (!max.ok) errors.max = max.error;
  if (
    min.ok &&
    max.ok &&
    min.value !== null &&
    max.value !== null &&
    min.value > max.value
  ) {
    errors.max = "El máximo no puede ser menor que el mínimo.";
  }
  return errors;
}

/**
 * The request for the filters. Numeric filters that are empty or invalid and
 * option filters without options are left out.
 */
export function buildRequest(filters: SelectorFilters): SelectorSearchInput {
  const input: SelectorSearchInput = {};
  const search = filters.search.trim();
  if (search) input.search = search;
  if (filters.sectorId !== null) input.sectorIds = [filters.sectorId];
  if (filters.categoryId !== null) input.categoryIds = [filters.categoryId];
  if (filters.tagIds.length > 0) input.tagIds = filters.tagIds;
  const numeric = entries(filters.numeric).flatMap(([attributeId, draft]) => {
    const min = parseBound(draft.min);
    const max = parseBound(draft.max);
    if (!min.ok || !max.ok || Object.keys(numericErrors(draft)).length > 0) {
      return [];
    }
    if (min.value === null && max.value === null) {
      return [];
    }
    return [
      {
        attributeId,
        ...(min.value !== null && { min: min.value }),
        ...(max.value !== null && { max: max.value }),
      },
    ];
  });
  if (numeric.length > 0) input.numeric = numeric;
  const options = entries(filters.options)
    .filter(([, optionIds]) => optionIds.length > 0)
    .map(([attributeId, optionIds]) => ({ attributeId, optionIds }));
  if (options.length > 0) input.options = options;
  return input;
}

/**
 * The request without numeric and option filters, to learn the facets. Only
 * the facets are used, so it asks for the first, smallest page whatever page
 * is being viewed.
 */
export function scopeRequest(input: SelectorSearchInput): SelectorSearchInput {
  const scope: SelectorSearchInput = {
    ...input,
    page: 1,
    pageSize: SELECTOR_PAGE_SIZES[0],
  };
  delete scope.numeric;
  delete scope.options;
  return scope;
}

/** Sector and category, which decide the facets on offer. */
export function scopeKey(filters: SelectorFilters): string {
  return `${filters.sectorId ?? ""}|${filters.categoryId ?? ""}`;
}

/**
 * Drops the selections that the facets no longer offer: attributes outside
 * the templates in scope, options and tags that are gone.
 */
export function prune(
  filters: SelectorFilters,
  facets: SelectorFacets,
): SelectorFilters {
  const numericIds = new Set(facets.numeric.map((facet) => facet.attribute.id));
  const optionIds = new Map(
    facets.options.map((facet) => [
      facet.attribute.id,
      new Set(facet.options.map((option) => option.id)),
    ]),
  );
  const tagIds = new Set(
    facets.tags.flatMap((facet) => facet.tags.map((tag) => tag.id)),
  );
  return {
    ...filters,
    tagIds: filters.tagIds.filter((id) => tagIds.has(id)),
    numeric: Object.fromEntries(
      entries(filters.numeric).filter(([id]) => numericIds.has(id)),
    ),
    options: Object.fromEntries(
      entries(filters.options).flatMap(([id, selected]) => {
        const offered = optionIds.get(id);
        const kept = selected.filter((option) => offered?.has(option));
        return offered && kept.length > 0 ? [[id, kept]] : [];
      }),
    ),
  };
}

/**
 * Removes the selection that the API rejected, e.g. field "options.1.optionIds"
 * of the request that was sent. Without a known field every filter is
 * cleared, the search too, so the next request cannot fail the same way.
 */
export function removeInvalid(
  filters: SelectorFilters,
  sent: SelectorSearchInput,
  field: string | undefined,
): SelectorFilters {
  const [name, index] = field?.split(".") ?? [];
  if (name === "sectorIds") {
    return { ...filters, sectorId: null, categoryId: null };
  }
  if (name === "categoryIds") {
    return { ...filters, categoryId: null };
  }
  if (name === "tagIds") {
    return { ...filters, tagIds: [] };
  }
  const position = Number(index);
  if (name === "numeric" && sent.numeric?.[position]) {
    const numeric = { ...filters.numeric };
    delete numeric[sent.numeric[position].attributeId];
    return { ...filters, numeric };
  }
  if (name === "options" && sent.options?.[position]) {
    const options = { ...filters.options };
    delete options[sent.options[position].attributeId];
    return { ...filters, options };
  }
  return EMPTY_FILTERS;
}

/** ":" and ";" separate the numeric filters in the URL, so they are dropped. */
export function cleanDraft(text: string): string {
  return text.replace(/[:;]/g, "");
}

export function sameFilters(a: SelectorFilters, b: SelectorFilters): boolean {
  return toQuery(a) === toQuery(b);
}

export function hasFilters(filters: SelectorFilters): boolean {
  return toQuery(filters) !== "";
}

/**
 * Query string of the filters, e.g.
 * q=carbo&sector=2&tags=6,9&opt=3:1,2&num=19:1600:
 */
export function toQuery(filters: SelectorFilters): string {
  const query = new URLSearchParams();
  if (filters.search.trim()) query.set("q", filters.search.trim());
  if (filters.sectorId !== null) query.set("sector", String(filters.sectorId));
  if (filters.categoryId !== null) {
    query.set("category", String(filters.categoryId));
  }
  if (filters.tagIds.length > 0) query.set("tags", filters.tagIds.join(","));
  const options = entries(filters.options)
    .filter(([, ids]) => ids.length > 0)
    .map(([id, ids]) => `${id}:${ids.join(",")}`);
  if (options.length > 0) query.set("opt", options.join(";"));
  const numeric = entries(filters.numeric)
    .filter(([, draft]) => draft.min.trim() || draft.max.trim())
    .map(
      ([id, draft]) =>
        `${id}:${cleanDraft(draft.min.trim())}:${cleanDraft(draft.max.trim())}`,
    );
  if (numeric.length > 0) query.set("num", numeric.join(";"));
  return query.toString();
}

type QueryValue = string | string[] | undefined;

/** Reads the filters back from the query; malformed parts are ignored. */
export function fromQuery(
  query: Record<string, QueryValue>,
): SelectorFilters {
  const read = (key: string) => {
    const value = query[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const options: Record<number, number[]> = {};
  for (const part of read("opt").split(";")) {
    const [id, list = ""] = part.split(":");
    const attributeId = toId(id);
    const ids = parseIds(list);
    if (attributeId !== null && ids.length > 0) options[attributeId] = ids;
  }
  const numeric: Record<number, NumericDraft> = {};
  for (const part of read("num").split(";")) {
    const [id, min = "", max = ""] = part.split(":");
    const attributeId = toId(id);
    if (attributeId !== null && (min || max)) {
      numeric[attributeId] = { min, max };
    }
  }
  return {
    search: read("q").slice(0, 100),
    sectorId: toId(read("sector")),
    categoryId: toId(read("category")),
    tagIds: parseIds(read("tags")),
    options,
    numeric,
  };
}

/** Choices of "Por página"; the API accepts no others. */
export const SELECTOR_PAGE_SIZES = [20, 50, 100] as const;

export type SelectorPageSize = (typeof SELECTOR_PAGE_SIZES)[number];

/** Page of the results; kept apart from the filters, which reset it. */
export interface SelectorPaging {
  page: number;
  pageSize: SelectorPageSize;
}

export const DEFAULT_PAGING: SelectorPaging = { page: 1, pageSize: 20 };

/** Same ceiling as the API. */
const MAX_PAGE = 1_000_000;

export function isPageSize(value: number): value is SelectorPageSize {
  return (SELECTOR_PAGE_SIZES as readonly number[]).includes(value);
}

/**
 * Query string of the filters and the page, e.g. tags=6&page=2&pageSize=50.
 * The page and its size are left out when they are the defaults.
 */
export function toPagedQuery(
  filters: SelectorFilters,
  paging: SelectorPaging,
): string {
  const query = new URLSearchParams(toQuery(filters));
  if (paging.page !== DEFAULT_PAGING.page) {
    query.set("page", String(paging.page));
  }
  if (paging.pageSize !== DEFAULT_PAGING.pageSize) {
    query.set("pageSize", String(paging.pageSize));
  }
  return query.toString();
}

/** Reads the page back from the query; invalid values fall back to defaults. */
export function pagingFromQuery(
  query: Record<string, QueryValue>,
): SelectorPaging {
  const read = (key: string) => {
    const value = query[key];
    const text = (Array.isArray(value) ? value[0] : value) ?? "";
    return /^\d+$/.test(text) ? Number(text) : null;
  };
  const page = read("page");
  const pageSize = read("pageSize");
  return {
    page:
      page !== null && page >= 1 && page <= MAX_PAGE
        ? page
        : DEFAULT_PAGING.page,
    pageSize:
      pageSize !== null && isPageSize(pageSize)
        ? pageSize
        : DEFAULT_PAGING.pageSize,
  };
}

const MAX_ID = 2_147_483_647;

function toId(text: string | undefined): number | null {
  if (!text || !/^\d+$/.test(text)) return null;
  const id = Number(text);
  return id >= 1 && id <= MAX_ID ? id : null;
}

function parseIds(list: string): number[] {
  return [
    ...new Set(
      list
        .split(",")
        .map(toId)
        .filter((id): id is number => id !== null),
    ),
  ];
}

function entries<T>(record: Record<number, T>): [number, T][] {
  return Object.entries(record).map(([id, value]) => [Number(id), value]);
}
