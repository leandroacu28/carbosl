import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api/client";
import { useSessionExpired } from "./use-session-expired";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const expectedTarget = `/login?expired=1&next=${encodeURIComponent(
  "/catalogo/selector?q=super",
)}`;

describe("useSessionExpired", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    router.replace.mockReset();
    router.refresh.mockReset();
    window.history.replaceState(null, "", "/catalogo/selector?q=super");
  });

  it("ignores errors that are not a 401", () => {
    const logout = vi.spyOn(api, "logout").mockResolvedValue(undefined);
    const { result } = renderHook(() => useSessionExpired());

    expect(result.current(new ApiError(403, "Sin permiso."))).toBe(false);
    expect(result.current(new Error("boom"))).toBe(false);
    expect(logout).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("clears the session before sending the user to login", async () => {
    const calls: string[] = [];
    vi.spyOn(api, "logout").mockImplementation(async () => {
      calls.push("logout");
    });
    router.replace.mockImplementation(() => calls.push("replace"));
    const { result } = renderHook(() => useSessionExpired());

    expect(result.current(new ApiError(401, "Sesión vencida."))).toBe(true);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(expectedTarget),
    );
    expect(calls).toEqual(["logout", "replace"]);
    expect(router.refresh).toHaveBeenCalled();
  });

  it("redirects anyway when clearing the session hangs", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(api, "logout").mockReturnValue(new Promise(() => {}));
      const { result } = renderHook(() => useSessionExpired());

      result.current(new ApiError(401, "Sesión vencida."));
      await vi.advanceTimersByTimeAsync(2999);
      expect(router.replace).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(router.replace).toHaveBeenCalledWith(expectedTarget);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still redirects when clearing the session fails", async () => {
    vi.spyOn(api, "logout").mockRejectedValue(
      new ApiError(503, "Sin servicio."),
    );
    const { result } = renderHook(() => useSessionExpired());

    result.current(new ApiError(401, "Sesión vencida."));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(expectedTarget),
    );
  });
});
