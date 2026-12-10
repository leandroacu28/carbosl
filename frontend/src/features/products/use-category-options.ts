"use client";

import { useCallback } from "react";

import { useResource } from "@/hooks/use-resource";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Category } from "@/lib/api/types";

/** The API caps a page at 100, far above the categories of a sector. */
const MAX_CATEGORIES = 100;

export interface CategoryOptions {
  /** Null until the first successful load. */
  categories: Category[] | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

/**
 * Categories of a sector, or of every sector when it is omitted. Nothing is
 * loaded while `enabled` is false, e.g. for a user who cannot read Categorías.
 */
export function useCategoryOptions(
  sectorId?: number,
  enabled = true,
): CategoryOptions {
  const load = useCallback(
    (signal: AbortSignal) =>
      api.categories
        .list(
          { page: 1, pageSize: MAX_CATEGORIES, search: "", sectorId },
          signal,
        )
        .then((page) => page.items),
    [sectorId],
  );
  const resource = useResource(enabled ? load : null);
  return {
    // Categories of a previous sector are not options for this one.
    categories:
      resource.value?.every(
        (category) => sectorId === undefined || category.sector.id === sectorId,
      )
        ? resource.value
        : null,
    error: resource.error
      ? resource.error instanceof ApiError
        ? resource.error.message
        : UNAVAILABLE_MESSAGE
      : null,
    loading: resource.loading,
    retry: resource.reload,
  };
}
