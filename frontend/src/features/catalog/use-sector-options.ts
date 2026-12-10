"use client";

import { useCallback, useEffect, useState } from "react";

import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Sector } from "@/lib/api/types";

/** The API caps a page at 100, far above the number of plant sectors. */
const MAX_SECTORS = 100;

export interface SectorOptions {
  /** Null until the first successful load. */
  sectors: Sector[] | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

/**
 * Every sector, for filters and selects. Nothing is loaded while `enabled`
 * is false, e.g. for a user who cannot read Sectores.
 */
export function useSectorOptions(enabled = true): SectorOptions {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number;
    sectors: Sector[] | null;
    error: string | null;
  }>({ attempt: -1, sectors: null, error: null });
  const handleSessionExpired = useSessionExpired();

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    api.sectors
      .list({ page: 1, pageSize: MAX_SECTORS, search: "" }, controller.signal)
      .then(
        (page) => {
          if (controller.signal.aborted) return;
          setResult({ attempt, sectors: page.items, error: null });
        },
        (error: unknown) => {
          if (controller.signal.aborted || handleSessionExpired(error)) return;
          setResult((current) => ({
            attempt,
            // A failed retry keeps the options loaded before.
            sectors: current.sectors,
            error:
              error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
          }));
        },
      );
    return () => controller.abort();
  }, [attempt, enabled, handleSessionExpired]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const loading = enabled && result.attempt !== attempt;
  return {
    sectors: result.sectors,
    error: loading ? null : result.error,
    loading,
    retry,
  };
}
