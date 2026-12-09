"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { api, ApiError } from "@/lib/api/client";
import { SESSION_EXPIRED_PARAM } from "@/lib/session-expired";

const LOGOUT_TIMEOUT_MS = 3000;

/**
 * Returns a handler that sends the user to the login page when the API answers
 * 401. It reports whether the error was handled.
 *
 * The session cookie is cleared first, and the login page is told the session
 * expired. Otherwise, when the server-side session check still accepts the
 * cookie that the API rejected, the login page would redirect straight back
 * and the two pages would loop.
 */
export function useSessionExpired(): (error: unknown) => boolean {
  const router = useRouter();

  return useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError) || error.status !== 401) {
        return false;
      }
      const { pathname, search } = window.location;
      const next = encodeURIComponent(`${pathname}${search}`);
      const target = `/login?${SESSION_EXPIRED_PARAM}=1&next=${next}`;
      // Best effort: the redirect must happen even if the logout call fails
      // or hangs, so it waits at most LOGOUT_TIMEOUT_MS.
      const timeout = new Promise<void>((resolve) =>
        setTimeout(resolve, LOGOUT_TIMEOUT_MS),
      );
      void Promise.race([api.logout(), timeout])
        .catch(() => undefined)
        .finally(() => {
          router.replace(target);
          router.refresh();
        });
      return true;
    },
    [router],
  );
}
