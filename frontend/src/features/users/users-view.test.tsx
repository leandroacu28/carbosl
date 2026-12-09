import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";

import { api, ApiError } from "@/lib/api/client";
import type { ManagedUser, Role, User, UserPage } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { UsersView } from "./users-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

const master: User = { id: 1, username: "lacuna", role: "MASTER" };
const admin: User = { id: 2, username: "admin", role: "ADMIN" };

function managed(id: number, username: string, role: Role): ManagedUser {
  return {
    id,
    firstName: "Ana",
    lastName: "Pérez",
    dni: `3012345${id}`,
    username,
    role,
    isActive: true,
    createdAt: "2026-11-30T12:00:00.000Z",
    updatedAt: "2026-11-30T12:00:00.000Z",
    creator: { id: 1, username: "creator" },
    updater: null,
  };
}

const masterRow: ManagedUser = {
  ...managed(1, "lacuna", "MASTER"),
  firstName: null,
  lastName: null,
  dni: null,
  creator: null,
};
const rows = [
  managed(3, "employee", "EMPLOYEE"),
  managed(2, "admin", "ADMIN"),
  masterRow,
];
const pageOf = (items: ManagedUser[], total = items.length): UserPage => ({
  items,
  total,
  page: 1,
  pageSize: 20,
});

describe("UsersView", () => {
  let list: MockInstance<typeof api.users.list>;

  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [
      router.replace,
      router.refresh,
      toast.success,
      toast.info,
      toast.error,
    ]) {
      mock.mockReset();
    }
    list = vi.spyOn(api.users, "list").mockResolvedValue(pageOf(rows));
  });

  async function open(actor: User, username?: string) {
    render(<UsersView actor={actor} />);
    await screen.findByRole("table");
    await userEvent.click(
      screen.getByRole("button", {
        name: username ? `Acciones de ${username}` : "Nuevo usuario",
      }),
    );
    if (username) {
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Editar" }),
      );
    }
    return within(await screen.findByRole("dialog"));
  }

  describe("list", () => {
    it("shows a skeleton and then the rows with placeholders", async () => {
      render(<UsersView actor={master} />);
      expect(screen.getByText("Cargando usuarios…")).toBeInTheDocument();

      const role = await screen.findByText("Maestro", { selector: "td" });
      const row = role.closest("tr")!;
      // Name, last name, DNI and creator are missing.
      expect(within(row).getAllByText("—")).toHaveLength(4);
      expect(list).toHaveBeenCalledWith(
        { page: 1, pageSize: 20, search: "" },
        expect.any(AbortSignal),
      );
    });

    it("shows the empty state", async () => {
      list.mockResolvedValue(pageOf([]));
      render(<UsersView actor={master} />);
      expect(await screen.findByText("Aún no hay usuarios.")).toBeInTheDocument();
    });

    it("shows the error and retries", async () => {
      list.mockRejectedValueOnce(new ApiError(503, "Sin base de datos."));
      render(<UsersView actor={master} />);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Sin base de datos.",
      );
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByRole("table")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("goes to login when the session expired", async () => {
      list.mockRejectedValue(new ApiError(401, "Sesión vencida."));
      render(<UsersView actor={master} />);
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(
          expect.stringMatching(/^\/login\?expired=1&next=%2F/),
        ),
      );
    });

    it("searches after a pause from the first page, and clears", async () => {
      list.mockResolvedValue(pageOf(rows, 45));
      render(<UsersView actor={master} />);
      await screen.findByRole("table");
      await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();

      const search = screen.getByRole("searchbox", { name: "Buscar usuarios" });
      await userEvent.type(search, " ana ");
      await waitFor(() =>
        expect(list).toHaveBeenLastCalledWith(
          { page: 1, pageSize: 20, search: "ana" },
          expect.any(AbortSignal),
        ),
      );
      expect(list).toHaveBeenCalledTimes(3);

      await userEvent.clear(search);
      await waitFor(() =>
        expect(list).toHaveBeenLastCalledWith(
          { page: 1, pageSize: 20, search: "" },
          expect.any(AbortSignal),
        ),
      );
    });

    it("filters by role and page size from the first page", async () => {
      list.mockResolvedValue(pageOf(rows, 45));
      render(<UsersView actor={master} />);
      await screen.findByRole("table");
      await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();

      const role = screen.getByRole("combobox", { name: "Filtrar por rol" });
      await userEvent.selectOptions(role, "Administrador");
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 20, search: "", role: "ADMIN" },
        expect.any(AbortSignal),
      );

      const size = screen.getByRole("combobox", { name: "Por página" });
      await userEvent.selectOptions(size, "50");
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 50, search: "", role: "ADMIN" },
        expect.any(AbortSignal),
      );

      await userEvent.selectOptions(role, "Todos los roles");
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 50, search: "", role: undefined },
        expect.any(AbortSignal),
      );
    });

    it("offers to clear the filters only while there are any", async () => {
      list.mockResolvedValue(pageOf(rows, 45));
      render(<UsersView actor={master} />);
      await screen.findByRole("table");
      const clear = () => screen.queryByRole("button", { name: "Limpiar" });
      expect(clear()).not.toBeInTheDocument();

      const search = screen.getByRole("searchbox", { name: "Buscar usuarios" });
      const role = screen.getByRole("combobox", { name: "Filtrar por rol" });
      const size = screen.getByRole("combobox", { name: "Por página" });
      await userEvent.selectOptions(size, "50");
      expect(clear()).not.toBeInTheDocument();
      await userEvent.selectOptions(role, "Administrador");
      await userEvent.type(search, "ana");
      await waitFor(() =>
        expect(list).toHaveBeenLastCalledWith(
          { page: 1, pageSize: 50, search: "ana", role: "ADMIN" },
          expect.any(AbortSignal),
        ),
      );

      await userEvent.click(clear()!);
      expect(list).toHaveBeenLastCalledWith(
        { page: 1, pageSize: 50, search: "", role: undefined },
        expect.any(AbortSignal),
      );
      expect(search).toHaveValue("");
      expect(search).toHaveFocus();
      expect(role).toHaveValue("");
      expect(clear()).not.toBeInTheDocument();
    });

    it("ignores a stale response that arrives late", async () => {
      let resolveFirst!: (page: UserPage) => void;
      list.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      );
      list.mockResolvedValueOnce(pageOf([managed(8, "newest", "EMPLOYEE")]));
      render(<UsersView actor={master} />);
      fireEvent.change(screen.getByRole("searchbox"), {
        target: { value: "new" },
      });
      expect(await screen.findByText("newest")).toBeInTheDocument();

      resolveFirst(pageOf([managed(9, "stale", "EMPLOYEE")]));
      await Promise.resolve();
      expect(screen.queryByText("stale")).not.toBeInTheDocument();
      expect(screen.getByText("newest")).toBeInTheDocument();
    });

    it("returns to the last page when the current one disappears", async () => {
      list.mockResolvedValueOnce(pageOf(rows, 21));
      list.mockResolvedValueOnce(pageOf([], 20));
      render(<UsersView actor={master} />);
      await screen.findByRole("table");
      await userEvent.click(screen.getByRole("button", { name: "Siguiente" }));
      expect(await screen.findByText("Página 1 de 1")).toBeInTheDocument();
      await waitFor(() => expect(list).toHaveBeenCalledTimes(3));
    });

    it("offers an actions menu on every row", async () => {
      render(<UsersView actor={admin} />);
      await screen.findByRole("table");
      const names = screen
        .getAllByRole("button", { name: /^Acciones de/ })
        .map((button) => button.getAttribute("aria-label"));
      expect(names).toEqual([
        "Acciones de employee",
        "Acciones de admin",
        "Acciones de lacuna",
      ]);
    });
  });

  describe("row actions", () => {
    async function menuItems(actor: User, username: string) {
      render(<UsersView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: `Acciones de ${username}` }),
      );
      const menu = await screen.findByRole("menu");
      return within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent);
    }

    async function pick(actor: User, username: string, item: string) {
      render(<UsersView actor={actor} />);
      await screen.findByRole("table");
      await userEvent.click(
        screen.getByRole("button", { name: `Acciones de ${username}` }),
      );
      await userEvent.click(await screen.findByRole("menuitem", { name: item }));
    }

    it.each<[User, string, string[]]>([
      [master, "employee", ["Editar", "Información", "Dar de baja"]],
      [master, "admin", ["Editar", "Información", "Dar de baja"]],
      // The own status is locked.
      [master, "lacuna", ["Editar", "Información"]],
      [admin, "employee", ["Editar", "Información", "Dar de baja"]],
      [admin, "admin", ["Editar", "Información"]],
      // Above the actor in the hierarchy: read-only.
      [admin, "lacuna", ["Información"]],
    ])("offers the actions by role (%o on %s)", async (actor, username, items) => {
      expect(await menuItems(actor, username)).toEqual(items);
    });

    it("offers to reactivate an inactive user", async () => {
      list.mockResolvedValue(
        pageOf([{ ...managed(3, "employee", "EMPLOYEE"), isActive: false }]),
      );
      const update = vi
        .spyOn(api.users, "update")
        .mockResolvedValue(managed(3, "employee", "EMPLOYEE"));
      expect(await menuItems(admin, "employee")).toEqual([
        "Editar",
        "Información",
        "Dar de alta",
      ]);
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Dar de alta" }),
      );
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(3, { isActive: true }),
      );
    });

    it("deactivates a user, reloads and offers to undo", async () => {
      const update = vi
        .spyOn(api.users, "update")
        .mockResolvedValue(managed(3, "employee", "EMPLOYEE"));
      await pick(admin, "employee", "Dar de baja");
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(3, { isActive: false }),
      );
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "El usuario employee se dio de baja.",
          expect.objectContaining({
            position: "bottom-right",
            action: expect.objectContaining({ label: "Deshacer" }),
          }),
        ),
      );
      await waitFor(() => expect(list).toHaveBeenCalledTimes(2));

      const [, options] = toast.success.mock.calls[0];
      options.action.onClick();
      await waitFor(() =>
        expect(update).toHaveBeenLastCalledWith(3, { isActive: true }),
      );
      // Undoing does not offer to undo again.
      await waitFor(() =>
        expect(toast.success).toHaveBeenLastCalledWith(
          "El usuario employee se dio de alta.",
          { position: "bottom-right" },
        ),
      );
    });

    it("reports a refusal and keeps the list", async () => {
      vi.spyOn(api.users, "update").mockRejectedValue(
        new ApiError(403, "No tiene permisos para administrar usuarios con ese rol."),
      );
      await pick(master, "admin", "Dar de baja");
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "No tiene permisos para administrar usuarios con ese rol.",
          { position: "bottom-right" },
        ),
      );
      expect(toast.success).not.toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(1);
    });

    it("sends an expired session to the login page", async () => {
      vi.spyOn(api, "logout").mockResolvedValue(undefined);
      vi.spyOn(api.users, "update").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      await pick(admin, "employee", "Dar de baja");
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(
          expect.stringMatching(/^\/login\?/),
        ),
      );
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("shows who created and last edited the user", async () => {
      const get = vi.spyOn(api.users, "get").mockResolvedValue({
        ...managed(1, "lacuna", "MASTER"),
        createdAt: "2026-12-01T13:05:00.000Z",
        updatedAt: "2026-12-02T18:40:00.000Z",
        creator: { id: 1, username: "lacuna", firstName: null, lastName: null },
        updater: { id: 2, username: "ana", firstName: "Ana", lastName: "Pérez" },
      });
      // Read-only rows still offer the information.
      await pick(admin, "lacuna", "Información");
      const dialog = within(await screen.findByRole("dialog"));
      expect(
        dialog.getByRole("heading", { name: "Información del usuario" }),
      ).toBeInTheDocument();
      expect(
        dialog.getByText(
          "Quién creó al usuario lacuna y quién lo modificó por última vez.",
        ),
      ).toBeInTheDocument();
      expect(
        await dialog.findByText(
          `lacuna · ${formatDateTime("2026-12-01T13:05:00.000Z")}`,
        ),
      ).toBeInTheDocument();
      expect(
        dialog.getByText(
          `Ana Pérez · ${formatDateTime("2026-12-02T18:40:00.000Z")}`,
        ),
      ).toBeInTheDocument();
      expect(get).toHaveBeenCalledWith(1, expect.any(AbortSignal));

      await userEvent.click(
        dialog.getByText("Cerrar", { selector: '[data-slot="button"]' }),
      );
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Acciones de lacuna" }),
        ).toHaveFocus(),
      );
    });
  });

  describe("create", () => {
    async function fill(form: Awaited<ReturnType<typeof open>>) {
      await userEvent.type(form.getByLabelText("Nombre"), " Ana ");
      await userEvent.type(form.getByLabelText("Apellido"), "Pérez");
      await userEvent.type(form.getByLabelText("DNI"), "30.123.456");
      await userEvent.type(form.getByLabelText("Usuario"), " Ana.P ");
      await userEvent.type(form.getByLabelText("Contraseña"), " secret-1 ");
    }
    const save = (form: Awaited<ReturnType<typeof open>>) =>
      userEvent.click(form.getByRole("button", { name: "Guardar" }));

    it("validates before calling the API", async () => {
      const create = vi.spyOn(api.users, "create");
      const form = await open(master);
      await save(form);
      expect(await form.findByText("Ingrese el nombre.")).toBeInTheDocument();
      expect(
        form.getByText("El DNI debe tener 7 u 8 dígitos."),
      ).toBeInTheDocument();
      expect(
        form.getByText("La contraseña debe tener al menos 8 caracteres."),
      ).toBeInTheDocument();
      expect(form.getByLabelText("Nombre")).toHaveFocus();
      expect(create).not.toHaveBeenCalled();
    });

    it("sends normalized data, closes, restores focus and refreshes", async () => {
      const create = vi
        .spyOn(api.users, "create")
        .mockResolvedValue(managed(9, "ana.p", "EMPLOYEE"));
      const form = await open(master);
      // New users are always active.
      expect(form.queryByLabelText("Activo")).not.toBeInTheDocument();
      await fill(form);
      await save(form);

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(create).toHaveBeenCalledWith({
        firstName: "Ana",
        lastName: "Pérez",
        dni: "30123456",
        username: "ana.p",
        password: " secret-1 ",
        role: "EMPLOYEE",
        isActive: true,
      });
      expect(toast.success).toHaveBeenCalled();
      expect(list).toHaveBeenCalledTimes(2);
      expect(router.refresh).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Nuevo usuario" }),
        ).toHaveFocus(),
      );
    });

    it.each([
      [master, ["Administrador", "Empleado"]],
      [admin, ["Empleado"]],
    ])("offers only assignable roles", async (actor, labels) => {
      const form = await open(actor);
      expect(
        form.getAllByRole("option").map((option) => option.textContent),
      ).toEqual(labels);
    });

    it.each([
      ["dni", "DNI"],
      ["username", "Usuario"],
    ])("attaches a duplicate %s to its field", async (field, label) => {
      vi.spyOn(api.users, "create").mockRejectedValue(
        new ApiError(409, "Ya existe.", field),
      );
      const form = await open(master);
      await fill(form);
      await save(form);
      expect(await form.findByText("Ya existe.")).toBeInTheDocument();
      expect(form.getByLabelText(label)).toBeInvalid();
      expect(form.getByLabelText(label)).toHaveFocus();
      expect(form.getByRole("button", { name: "Guardar" })).toBeEnabled();
    });

    it.each([
      new ApiError(403, "Sin permisos."),
      new ApiError(400, "Datos no válidos.", undefined, ["Detalle."]),
      new ApiError(0, "Sin conexión."),
    ])("shows other errors in the form", async (error) => {
      vi.spyOn(api.users, "create").mockRejectedValue(error);
      const form = await open(master);
      await fill(form);
      await save(form);
      expect(await form.findByRole("alert")).toHaveTextContent(
        [error.message, ...error.details].join(" "),
      );
    });

    it("cannot be submitted twice nor closed while saving", async () => {
      const create = vi
        .spyOn(api.users, "create")
        .mockReturnValue(new Promise(() => {}));
      const form = await open(master);
      await fill(form);
      await save(form);
      expect(
        await form.findByRole("button", { name: "Guardando…" }),
      ).toBeDisabled();
      await userEvent.type(form.getByLabelText("DNI"), "{Enter}");
      await userEvent.keyboard("{Escape}");
      expect(create).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  describe("edit", () => {
    it("sends only the changed fields and omits a blank password", async () => {
      const update = vi
        .spyOn(api.users, "update")
        .mockResolvedValue(managed(3, "employee", "ADMIN"));
      const form = await open(master, "employee");
      await userEvent.clear(form.getByLabelText("Nombre"));
      await userEvent.type(form.getByLabelText("Nombre"), "Juana");
      await userEvent.selectOptions(form.getByLabelText("Rol"), "ADMIN");
      await userEvent.click(form.getByLabelText("Activo"));
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(3, {
          firstName: "Juana",
          role: "ADMIN",
          isActive: false,
        }),
      );
      expect(router.refresh).not.toHaveBeenCalled();
    });

    it("does not call the API without changes", async () => {
      const update = vi.spyOn(api.users, "update");
      const form = await open(master, "employee");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(toast.info).toHaveBeenCalled());
      expect(update).not.toHaveBeenCalled();
    });

    it("locks username, role and status of the own account", async () => {
      const update = vi
        .spyOn(api.users, "update")
        .mockResolvedValue(managed(2, "admin", "ADMIN"));
      const form = await open(admin, "admin");
      expect(form.getByLabelText("Usuario")).toHaveAttribute("readonly");
      expect(form.getByLabelText("Rol")).toHaveAttribute("readonly");
      expect(form.getByLabelText("Rol")).toHaveValue("Administrador");
      expect(form.queryByLabelText("Activo")).not.toBeInTheDocument();

      await userEvent.type(form.getByLabelText("Contraseña"), "new-secret");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(2, { password: "new-secret" }),
      );
      await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    });

    it("goes to login when the session expired", async () => {
      vi.spyOn(api.users, "update").mockRejectedValue(
        new ApiError(401, "Sesión vencida."),
      );
      const form = await open(master, "employee");
      await userEvent.type(form.getByLabelText("Nombre"), "x");
      await userEvent.click(form.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(router.replace).toHaveBeenCalled());
    });
  });
});
