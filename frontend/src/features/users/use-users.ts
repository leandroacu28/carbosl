"use client";

import { useCallback, useEffect, useState } from "react";

import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ListUsersParams, UserPage } from "@/lib/api/types";

interface Result {
  /** Request that produced this result. */
  key: string;
  data: UserPage | null;
  error: string | null;
}

/**
 * Loads a page of users. The previous page stays available while the next one
 * loads, and responses of superseded requests are discarded.
 */
export function useUsers({ page, pageSize, search, role }: ListUsersParams) {
  const [reloads, setReloads] = useState(0);
  const [result, setResult] = useState<Result>({
    key: "",
    data: null,
    error: null,
  });
  const handleSessionExpired = useSessionExpired();
  const key = JSON.stringify([page, pageSize, search, role, reloads]);

  useEffect(() => {
    const controller = new AbortController();
    api.users
      .list({ page, pageSize, search, role }, controller.signal)
      .then(
        (data) => {
          if (controller.signal.aborted) return;
          setResult({ key, data, error: null });
        },
        (error: unknown) => {
          if (controller.signal.aborted || handleSessionExpired(error)) return;
          setResult({
            key,
            data: null,
            error:
              error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
          });
        },
      );
    return () => controller.abort();
  }, [key, page, pageSize, search, role, handleSessionExpired]);

  const reload = useCallback(() => setReloads((count) => count + 1), []);
  const loading = result.key !== key;
  return {
    data: result.data,
    error: loading ? null : result.error,
    loading,
    reload,
  };
}
