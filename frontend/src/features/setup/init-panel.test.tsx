import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import { InitPanel } from "./init-panel";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const pending = { initialized: false, masterUsername: "lacuna" };
const done = { initialized: true, masterUsername: null };

describe("InitPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    router.replace.mockReset();
  });

  const clickInitialize = async () =>
    userEvent.click(
      await screen.findByRole("button", { name: "Inicializar sistema" }),
    );

  it("shows the master username while not initialized", async () => {
    vi.spyOn(api, "setupStatus").mockResolvedValue(pending);
    render(<InitPanel />);
    expect(await screen.findByText("lacuna")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("redirects to login when already initialized", async () => {
    vi.spyOn(api, "setupStatus").mockResolvedValue(done);
    render(<InitPanel />);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/login"),
    );
    expect(
      screen.queryByRole("button", { name: "Inicializar sistema" }),
    ).not.toBeInTheDocument();
  });

  it("initializes, notifies and goes to login", async () => {
    vi.spyOn(api, "setupStatus").mockResolvedValue(pending);
    vi.spyOn(api, "initialize").mockResolvedValue(done);
    const success = vi.spyOn(toast, "success");
    render(<InitPanel />);
    await clickInitialize();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/login"),
    );
    expect(success).toHaveBeenCalledOnce();
  });

  it("shows the API error when initialization is refused", async () => {
    vi.spyOn(api, "setupStatus").mockResolvedValue(pending);
    vi.spyOn(api, "initialize").mockRejectedValue(
      new ApiError(403, "Contraseña predeterminada no permitida."),
    );
    render(<InitPanel />);
    await clickInitialize();

    expect(
      await screen.findByText("Contraseña predeterminada no permitida."),
    ).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("checks the status again after a conflict", async () => {
    vi.spyOn(api, "setupStatus")
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(done);
    vi.spyOn(api, "initialize").mockRejectedValue(
      new ApiError(409, "El sistema ya fue inicializado."),
    );
    render(<InitPanel />);
    await clickInitialize();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/login"),
    );
  });

  it("offers a retry when the API is unreachable", async () => {
    vi.spyOn(api, "setupStatus")
      .mockRejectedValueOnce(new ApiError(0, UNAVAILABLE_MESSAGE))
      .mockResolvedValueOnce(pending);
    render(<InitPanel />);

    expect(await screen.findByText(UNAVAILABLE_MESSAGE)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("lacuna")).toBeInTheDocument();
  });
});
