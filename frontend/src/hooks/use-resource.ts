"use client";

import { useCallback, useEffect, useState } from "react";

import { useSessionExpired } from "@/hooks/use-session-expired";
import type { ApiError } from "@/lib/api/client";

type Loader<T> = (signal: AbortSignal) => Promise<T>;

/**
 * Loads a resource, keeping the last good value when a retry fails. A new
 * `load` function is a different resource: until it answers, nothing of the
 * previous one is shown.
 */
export function useResource<T>(load: Loader<T> | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number;
    load: Loader<T> | null;
    value: T | null;
    error: ApiError | Error | null;
  }>({ attempt: -1, load: null, value: null, error: null });
  const handleSessionExpired = useSessionExpired();

  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    load(controller.signal).then(
      (value) => {
        if (controller.signal.aborted) return;
        setResult({ attempt, load, value, error: null });
      },
      (error: unknown) => {
        if (controller.signal.aborted || handleSessionExpired(error)) return;
        setResult((current) => ({
          attempt,
          load,
          value: current.load === load ? current.value : null,
          error: error instanceof Error ? error : new Error(String(error)),
        }));
      },
    );
    return () => controller.abort();
  }, [attempt, load, handleSessionExpired]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  const set = useCallback(
    (value: T) => setResult((current) => ({ ...current, value, error: null })),
    [],
  );
  const current = load !== null && result.load === load;
  const loading = load !== null && (!current || result.attempt !== attempt);
  return {
    value: current ? result.value : null,
    error: loading ? null : result.error,
    loading,
    reload,
    set,
  };
}
