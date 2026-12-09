"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type {
  SelectorFacets,
  SelectorResult,
  SelectorSearchInput,
} from "@/lib/api/types";
import {
  buildRequest,
  DEFAULT_PAGING,
  EMPTY_FILTERS,
  prune,
  removeInvalid,
  sameFilters,
  scopeKey,
  scopeRequest,
  toPagedQuery,
  type SelectorFilters,
  type SelectorPageSize,
  type SelectorPaging,
} from "./selector-filters";

/** Typing waits this long before searching. */
export const DEBOUNCE_MS = 300;

/** A request that the API rejected because a selection is no longer valid. */
export interface InvalidSelection {
  message: string;
  field?: string;
  request: SelectorSearchInput;
}

/** What is searched: the applied filters and the page of the results. */
interface Search extends SelectorPaging {
  filters: SelectorFilters;
}

interface Outcome {
  sent: Search | null;
  attempt: number;
  /** The last successful result, kept while the next one loads. */
  result: SelectorResult | null;
  error: string | null;
  invalid: InvalidSelection | null;
}

export interface SelectorState {
  /** As entered, including what is still being typed. */
  filters: SelectorFilters;
  /**
   * Applies a change and goes back to the first page. Typing passes debounce
   * so the search waits for a pause; clicks search at once.
   */
  change: (
    update: (filters: SelectorFilters) => SelectorFilters,
    debounce?: boolean,
  ) => void;
  /** The page requested, which may still be loading. */
  paging: SelectorPaging;
  /** Ignored while a typed search waits for a pause: that is sent instead. */
  goToPage: (page: number) => void;
  /** Goes back to the first page, since the pages change. */
  changePageSize: (pageSize: SelectorPageSize) => void;
  result: SelectorResult | null;
  error: string | null;
  invalid: InvalidSelection | null;
  loading: boolean;
  retry: () => void;
  /** Drops the selection that the API rejected and searches again. */
  recover: () => void;
  reset: () => void;
}

/**
 * Searches the selector as the filters or the page change. Only the latest
 * request counts: a newer one aborts the previous. When the sector or
 * category changes, the facets of the new scope are fetched first and the
 * numeric and option filters they no longer offer are dropped before
 * searching, since the API rejects filters outside the templates in scope.
 */
export function useSelector(
  initial: SelectorFilters,
  initialPaging: SelectorPaging = DEFAULT_PAGING,
): SelectorState {
  const [filters, setFilters] = useState(initial);
  const [sent, setSent] = useState<Search>({
    filters: initial,
    ...initialPaging,
  });
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>({
    sent: null,
    attempt: -1,
    result: null,
    error: null,
    invalid: null,
  });
  const latest = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Facets of the scope last searched, to prune before a scope change. */
  const scopeFacets = useRef<{ key: string; facets: SelectorFacets } | null>(
    null,
  );
  const handleSessionExpired = useSessionExpired();

  /** Sends the typed filters still waiting for a pause, if any. */
  const pending = useRef<(() => void) | null>(null);

  const applyFilters = useCallback(
    (
      update: (filters: SelectorFilters) => SelectorFilters,
      { debounce = false, keepPage = false } = {},
    ) => {
      const next = update(latest.current);
      latest.current = next;
      setFilters(next);
      clearTimeout(timer.current);
      // The matches change, so the page goes back to the first one when the
      // search is sent, not while typing.
      const send = () => {
        pending.current = null;
        setSent((current) => ({
          ...current,
          filters: next,
          page: keepPage ? current.page : 1,
        }));
      };
      if (debounce) {
        pending.current = send;
        timer.current = setTimeout(send, DEBOUNCE_MS);
      } else {
        send();
      }
    },
    [],
  );

  const change = useCallback(
    (
      update: (filters: SelectorFilters) => SelectorFilters,
      debounce = false,
    ) => applyFilters(update, { debounce }),
    [applyFilters],
  );

  /**
   * Sends the typed filters now instead of after the pause. Returns whether
   * there were any; their search starts over from the first page.
   */
  const flush = useCallback(() => {
    const send = pending.current;
    if (!send) return false;
    clearTimeout(timer.current);
    send();
    return true;
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const request: SelectorSearchInput = {
      ...buildRequest(sent.filters),
      page: sent.page,
      pageSize: sent.pageSize,
    };
    const key = scopeKey(sent.filters);

    async function search() {
      const filtered = request.numeric || request.options;
      if (filtered && scopeFacets.current?.key !== key) {
        const probe = await api.selector.search(scopeRequest(request), signal);
        if (signal.aborted) return;
        scopeFacets.current = { key, facets: probe.facets };
        if (!sameFilters(prune(sent.filters, probe.facets), sent.filters)) {
          // Searches again with what the new scope offers. The page asked
          // for, e.g. by a link, is kept; one past the end is moved below.
          applyFilters((current) => prune(current, probe.facets), {
            keepPage: true,
          });
          return;
        }
      }
      const result = await api.selector.search(request, signal);
      if (signal.aborted) return;
      scopeFacets.current = { key, facets: result.facets };
      // The page is past the end, e.g. from an old link: the API answers it
      // empty with the real total, so the last page is searched instead.
      const lastPage = Math.max(1, Math.ceil(result.total / sent.pageSize));
      if (result.items.length === 0 && sent.page > lastPage) {
        setSent((current) =>
          current === sent ? { ...current, page: lastPage } : current,
        );
        return;
      }
      setOutcome({ sent, attempt, result, error: null, invalid: null });
    }

    search().catch((error: unknown) => {
      if (signal.aborted || handleSessionExpired(error)) return;
      const invalid =
        error instanceof ApiError && error.status === 400
          ? { message: error.message, field: error.field, request }
          : null;
      setOutcome((current) => ({
        sent,
        attempt,
        result: current.result,
        error: invalid
          ? null
          : error instanceof ApiError
            ? error.message
            : UNAVAILABLE_MESSAGE,
        invalid,
      }));
    });
    return () => controller.abort();
  }, [sent, attempt, applyFilters, handleSessionExpired]);

  // The filters and the page live in the URL, so a search can be shared or
  // reloaded. history.replaceState keeps Next from rendering the page on the
  // server again. Replacing rather than pushing is intentional, as in the
  // other lists: Back leaves the selector instead of stepping through pages.
  useEffect(() => {
    const query = toPagedQuery(sent.filters, sent);
    if (window.location.search.replace(/^\?/, "") === query) return;
    const url = query ? `?${query}` : window.location.pathname;
    window.history.replaceState(window.history.state, "", url);
  }, [sent]);

  const loading = outcome.sent !== sent || outcome.attempt !== attempt;
  const invalid = loading ? null : outcome.invalid;

  return {
    filters,
    change,
    paging: { page: sent.page, pageSize: sent.pageSize },
    goToPage: useCallback(
      (page: number) => {
        // With a search still being typed, the page shown is of results
        // about to be replaced, so the typed search is sent, from the first
        // page, and the click is dropped.
        if (flush()) return;
        setSent((current) =>
          current.page === page ? current : { ...current, page },
        );
      },
      [flush],
    ),
    changePageSize: useCallback(
      (pageSize: SelectorPageSize) => {
        // The size still applies to the typed search, which starts over
        // from the first page anyway.
        flush();
        setSent((current) =>
          current.page === 1 && current.pageSize === pageSize
            ? current
            : { ...current, page: 1, pageSize },
        );
      },
      [flush],
    ),
    result: outcome.result,
    error: loading ? null : outcome.error,
    invalid,
    loading,
    retry: useCallback(() => setAttempt((count) => count + 1), []),
    recover: useCallback(() => {
      if (!invalid) return;
      scopeFacets.current = null;
      change((current) =>
        removeInvalid(current, invalid.request, invalid.field),
      );
    }, [change, invalid]),
    reset: useCallback(() => change(() => EMPTY_FILTERS), [change]),
  };
}
