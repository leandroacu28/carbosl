import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api/client";
import { UserMenu } from "./user-menu";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

async function openMenu() {
  render(<UserMenu user={{ id: 1, username: "lacuna", role: "MASTER" }} />);
  await userEvent.click(
    screen.getByRole("button", { name: "Menú de usuario: lacuna, Maestro" }),
  );
  return screen.findByRole("menuitem", { name: "Cerrar sesión" });
}

describe("UserMenu", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    router.replace.mockReset();
    toast.error.mockReset();
  });

  it("logs out and goes to login", async () => {
    vi.spyOn(api, "logout").mockResolvedValue(undefined);
    await userEvent.click(await openMenu());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
  });

  it("stays and reports the error when logging out fails", async () => {
    vi.spyOn(api, "logout").mockRejectedValue(
      new ApiError(503, "Sin base de datos."),
    );
    await userEvent.click(await openMenu());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Sin base de datos."),
    );
    expect(router.replace).not.toHaveBeenCalled();
  });
});
