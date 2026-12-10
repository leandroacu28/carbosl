// Plain module (no "use client"): the editor page, a server component, parses
// the draft with it.

/** Matches the VARCHAR(1000) column the API validates against. */
export const DETAIL_MAX_LENGTH = 1000;
/** Highest revision number the API accepts. */
export const MAX_REVISION_NUMBER = 9999;

/**
 * A new revision that only exists in the sheet editor: it starts as a copy of
 * the current one (or of `base`) and is created on the server only when the
 * user saves it. It travels in the URL of the editor, so cancelling, closing
 * the tab or losing the connection before saving leaves nothing behind.
 */
export interface RevisionDraft {
  number: number;
  /** YYYY-MM-DD. */
  date: string;
  /** Why the revision is created; already trimmed and not empty. */
  detail: string;
  /**
   * Revision whose values the draft copies instead of the current one's, to
   * restore an older content as a new revision; history is never rewritten.
   * The editor checks that it exists.
   */
  base?: number;
}

/** Search params of the editor URL that carry the draft. */
const PARAMS = {
  number: "nueva",
  date: "fecha",
  detail: "detalle",
  base: "base",
} as const;

export function revisionDraftHref(productId: number, draft: RevisionDraft): string {
  const query = new URLSearchParams({
    [PARAMS.number]: String(draft.number),
    [PARAMS.date]: draft.date,
    [PARAMS.detail]: draft.detail,
  });
  if (draft.base !== undefined) query.set(PARAMS.base, String(draft.base));
  return `/catalogo/productos/${productId}/editar?${query.toString()}`;
}

type SearchParams = Record<string, string | string[] | undefined>;

function single(params: SearchParams, name: string): string | undefined {
  const value = params[name];
  return Array.isArray(value) ? undefined : value;
}

/**
 * The draft in the editor search params: `null` when the URL does not ask for
 * a new revision, `"invalid"` when it does but the values are not usable.
 */
export function parseRevisionDraft(
  params: SearchParams,
): RevisionDraft | null | "invalid" {
  if (!(PARAMS.number in params)) return null;
  const number = single(params, PARAMS.number) ?? "";
  const date = single(params, PARAMS.date) ?? "";
  const detail = (single(params, PARAMS.detail) ?? "").trim();
  const base = PARAMS.base in params ? (single(params, PARAMS.base) ?? "") : null;
  if (
    !/^[0-9]{1,4}$/.test(number) ||
    Number(number) > MAX_REVISION_NUMBER ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !detail ||
    detail.length > DETAIL_MAX_LENGTH ||
    // Numbering only moves forward, so the copied revision is always older.
    (base !== null &&
      (!/^[0-9]{1,4}$/.test(base) || Number(base) >= Number(number)))
  ) {
    return "invalid";
  }
  return {
    number: Number(number),
    date,
    detail,
    ...(base !== null ? { base: Number(base) } : {}),
  };
}
