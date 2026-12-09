import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api/client";
import { LoginForm } from "./login-form";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("LoginForm", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    router.replace.mockReset();
    router.refresh.mockReset();
  });

  async function fillAndSubmit() {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Usuario"), " lacuna ");
    await user.type(screen.getByLabelText("Contraseña"), " pass ");
    await user.click(screen.getByRole("button", { name: "Ingresar" }));
  }

  it("explains that the session expired", () => {
    render(<LoginForm nextPath="/dashboard" sessionExpired />);
    expect(screen.getByText("Su sesión expiró")).toBeInTheDocument();
  });

  it("does not mention an expired session by default", () => {
    render(<LoginForm nextPath="/dashboard" />);
    expect(screen.queryByText("Su sesión expiró")).not.toBeInTheDocument();
  });

  it("requires both fields before calling the API", async () => {
    const login = vi.spyOn(api, "login");
    render(<LoginForm nextPath="/dashboard" />);
    await userEvent.click(screen.getByRole("button", { name: "Ingresar" }));

    expect(await screen.findByText("Ingrese su usuario.")).toBeInTheDocument();
    expect(screen.getByText("Ingrese su contraseña.")).toBeInTheDocument();
    expect(screen.getByLabelText("Usuario")).toBeInvalid();
    expect(login).not.toHaveBeenCalled();
  });

  it("signs in and goes to the requested path", async () => {
    const login = vi
      .spyOn(api, "login")
      .mockResolvedValue({ id: 1, username: "lacuna", role: "MASTER" });
    render(<LoginForm nextPath="/dashboard?x=1" />);
    await fillAndSubmit();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/dashboard?x=1"),
    );
    // The password is sent exactly as typed.
    expect(login).toHaveBeenCalledWith({
      username: "lacuna",
      password: " pass ",
    });
  });

  it("shows the API error and stays on the page", async () => {
    vi.spyOn(api, "login").mockRejectedValue(
      new ApiError(401, "Usuario o contraseña incorrectos."),
    );
    render(<LoginForm nextPath="/dashboard" />);
    await fillAndSubmit();

    expect(
      await screen.findByText("Usuario o contraseña incorrectos."),
    ).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ingresar" })).toBeEnabled();
  });

  it("disables the button while submitting", async () => {
    vi.spyOn(api, "login").mockReturnValue(new Promise(() => {}));
    render(<LoginForm nextPath="/dashboard" />);
    await fillAndSubmit();

    expect(
      await screen.findByRole("button", { name: "Ingresando…" }),
    ).toBeDisabled();
  });

  it("toggles password visibility", async () => {
    render(<LoginForm nextPath="/dashboard" />);
    const password = screen.getByLabelText("Contraseña");
    expect(password).toHaveAttribute("type", "password");
    await userEvent.click(
      screen.getByRole("button", { name: "Mostrar contraseña" }),
    );
    expect(password).toHaveAttribute("type", "text");
  });

  it("warns when the server is unavailable", () => {
    render(<LoginForm nextPath="/dashboard" serviceAvailable={false} />);
    expect(screen.getByRole("alert")).toHaveTextContent("no está disponible");
  });
});
