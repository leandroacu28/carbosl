"use client";

import { useCallback, useEffect, useState } from "react";

import { useSessionExpired } from "@/hooks/use-session-expired";
import { ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Page, PageParams } from "@/lib/api/types";

const SEARCH_DELAY_MS = 300;

/** Loads one page; must be a stable function, e.g. a method of `api`. */
type Fetcher<P, T> = (params: P, signal: AbortSignal) => Promise<Page<T>>;

interface Result<T> {
  /** Request that produced this result. */
  key: string;
  data: Page<T> | null;
  error: string | null;
}

/**
 * State of a paginated list with a debounced search. The previous page stays
 * visible while the next one loads, and responses of superseded requests are
 * discarded.
 */
export function usePagedList<P extends PageParams, T>(
  initial: P,
  fetcher: Fetcher<P, T>,
) {
  const [query, setQuery] = useState(initial.search);
  const [filter, setFilter] = useState<P>(initial);
  const [reloads, setReloads] = useState(0);
  const [result, setResult] = useState<Result<T>>({
    key: "",
    data: null,
    error: null,
  });
  const handleSessionExpired = useSessionExpired();
  const filterKey = JSON.stringify(filter);
  const key = JSON.stringify([filterKey, reloads]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = query.trim();
      setFilter((current) =>
        current.search === next
          ? current
          : { ...current, search: next, page: 1 },
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    fetcher(JSON.parse(filterKey) as P, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setResult({ key, data, error: null });
      },
      (error: unknown) => {
        if (controller.signal.aborted || handleSessionExpired(error)) return;
        setResult({
          key,
          data: null,
          error: error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
        });
      },
    );
    return () => controller.abort();
  }, [key, filterKey, fetcher, handleSessionExpired]);

  const loading = result.key !== key;
  const data = result.data;
  const pageCount = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;

  // The current page may disappear while the user is looking at it.
  const pastTheEnd = !loading && data !== null && filter.page > pageCount;
  useEffect(() => {
    if (!pastTheEnd) return;
    const timer = setTimeout(
      () => setFilter((current) => ({ ...current, page: pageCount })),
      0,
    );
    return () => clearTimeout(timer);
  }, [pastTheEnd, pageCount]);

  const goToPage = useCallback(
    (page: number) => setFilter((current) => ({ ...current, page })),
    [],
  );
  /** Goes back to the first page, since the results change. */
  const changeFilter = useCallback(
    (changes: Partial<P>) =>
      setFilter((current) => ({ ...current, ...changes, page: 1 })),
    [],
  );
  const reload = useCallback(() => setReloads((count) => count + 1), []);

  return {
    query,
    setQuery,
    filter,
    changeFilter,
    goToPage,
    data,
    error: loading ? null : result.error,
    loading,
    pageCount,
    reload,
  };
}
