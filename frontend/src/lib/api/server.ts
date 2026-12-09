import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { AUTH_COOKIE } from "@/lib/app-config";
import type { SetupStatus, User } from "./types";

const TIMEOUT_MS = 10_000;

function apiFetch(path: string, headers?: HeadersInit): Promise<Response> {
  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  return fetch(`${apiUrl}/api${path}`, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export type Session =
  | { status: "authenticated"; user: User }
  | { status: "unauthenticated" }
  /** The API could not answer, so nothing is known about the session. */
  | { status: "unavailable" };

/** Validates the session against the API. Memoized per request. */
export const getSession = cache(async (): Promise<Session> => {
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  if (!token) {
    return { status: "unauthenticated" };
  }
  try {
    const response = await apiFetch("/auth/me", {
      Cookie: `${AUTH_COOKIE}=${encodeURIComponent(token)}`,
    });
    if (response.status === 401) {
      return { status: "unauthenticated" };
    }
    if (!response.ok) {
      return { status: "unavailable" };
    }
    return { status: "authenticated", user: (await response.json()) as User };
  } catch {
    return { status: "unavailable" };
  }
});

/** Returns null when the API cannot answer. */
export async function getSetupStatus(): Promise<SetupStatus | null> {
  try {
    const response = await apiFetch("/setup/status");
    return response.ok ? ((await response.json()) as SetupStatus) : null;
  } catch {
    return null;
  }
}
