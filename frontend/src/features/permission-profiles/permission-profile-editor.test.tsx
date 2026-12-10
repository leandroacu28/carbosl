import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api/client";
import type { PermissionMap, PermissionProfileDetail } from "@/lib/api/types";
import { PermissionProfileEditor } from "./permission-profile-editor";

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

const SECTIONS = [
  "Selector",
  "Productos",
  "Sectores",
  "Categorías",
  "Atributos",
  "Etiquetas",
  "Usuarios",
];
const none: PermissionMap = {
  SELECTOR: "NONE",
  PRODUCTS: "NONE",
  SECTORS: "NONE",
  CATEGORIES: "NONE",
  ATTRIBUTES: "NONE",
  TAGS: "NONE",
  USERS: "NONE",
};
const stored: PermissionProfileDetail = {
  id: 4,
  name: "Asesor técnico",
  isActive: true,
  permissions: {
    ...none,
    SELECTOR: "READ",
    SECTORS: "READ",
    CATEGORIES: "READ",
  },
  createdAt: "2026-12-01T13:05:00.000Z",
  updatedAt: "2026-12-01T13:05:00.000Z",
  creator: null,
  updater: null,
};

function radio(section: string, level: string) {
  return within(screen.getByRole("radiogroup", { name: section })).getByRole(
    "radio",
    { name: level },
  );
}

/** A button of the "Aplicar a todas" toolbar. */
function applyAll(level: string) {
  return within(
    screen.getByRole("group", { name: "Aplicar a todas las secciones" }),
  ).getByRole("button", { name: level });
}

/** The live counts above the grid, e.g. "2 Total · 5 Solo lectura · …". */
function levelCounts() {
  return document.querySelector("[data-slot=level-counts]");
}

function checked(section: string) {
  const group = screen.getByRole("radiogroup", { name: section });
  return within(group)
    .getAllByRole("radio")
    .filter((input) => (input as HTMLInputElement).checked)
    .map((input) => input.getAttribute("value"));
}

describe("PermissionProfileEditor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [
      router.push,
      router.replace,
      toast.success,
      toast.info,
      toast.error,
    ]) {
      mock.mockReset();
    }
  });

  describe("create", () => {
    it("starts every section at Sin acceso, grouped by heading", () => {
      render(<PermissionProfileEditor mode="create" />);
      expect(
        screen.getByRole("heading", { name: "Nuevo perfil" }),
      ).toBeInTheDocument();
      expect(
        screen
          .getAllByRole("radiogroup")
          .map((group) => group.getAttribute("aria-labelledby")),
      ).toHaveLength(7);
      for (const section of SECTIONS) {
        expect(checked(section)).toEqual(["NONE"]);
        for (const level of ["Sin acceso", "Solo lectura", "Total"]) {
          expect(radio(section, level)).toBeInTheDocument();
        }
      }
      // The sidebar's groups, in its order.
      const sectionsOf = (name: string) =>
        within(screen.getByRole("group", { name }))
          .getAllByRole("radiogroup")
          .map((group) => group.getAttribute("aria-label"));
      expect(sectionsOf("Gestión")).toEqual(SECTIONS.slice(0, 4));
      expect(sectionsOf("Catálogo")).toEqual(["Atributos", "Etiquetas"]);
      expect(sectionsOf("Configuraciones")).toEqual(["Usuarios"]);
      expect(
        screen
          .getAllByRole("heading", { level: 3 })
          .map((heading) => heading.textContent),
      ).toEqual(["Gestión", "Catálogo", "Configuraciones"]);
      expect(screen.getByLabelText("Nombre")).toHaveAttribute(
        "maxLength",
        "100",
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("names each group by its section and each radio by its level", () => {
      render(<PermissionProfileEditor mode="create" />);
      const products = screen.getByRole("radiogroup", { name: "Productos" });
      expect(products).toHaveAccessibleName("Productos");
      const full = within(products).getByRole("radio", { name: "Total" });
      expect(full).toHaveAccessibleName("Total");
      expect(full).toHaveAttribute("value", "FULL");
      expect(
        within(products)
          .getAllByRole("radio")
          .map((input) => input.getAttribute("aria-label")),
      ).toEqual(["Sin acceso", "Solo lectura", "Total"]);
      for (const value of ["NONE", "READ", "FULL"]) {
        expect(screen.queryByRole("radio", { name: value })).toBeNull();
      }
      for (const group of screen.getAllByRole("radiogroup")) {
        expect(group).toHaveAccessibleName();
      }
    });

    it("titles the page as a new profile under its trail", () => {
      render(<PermissionProfileEditor mode="create" />);
      expect(
        screen.getByText("Configuraciones / Perfiles de permisos / Nuevo"),
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Nuevo perfil",
      );
    });

    it("moves the switch with the arrow keys, as a radio group", async () => {
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.click(radio("Productos", "Sin acceso"));
      expect(radio("Productos", "Sin acceso")).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}");
      expect(radio("Productos", "Solo lectura")).toHaveFocus();
      expect(checked("Productos")).toEqual(["READ"]);
      await userEvent.keyboard("{ArrowRight}");
      expect(checked("Productos")).toEqual(["FULL"]);
      await userEvent.keyboard("{ArrowLeft}");
      expect(checked("Productos")).toEqual(["READ"]);
      // Only the row moved.
      expect(checked("Sectores")).toEqual(["NONE"]);
    });

    it("counts the sections at each level as they change", async () => {
      render(<PermissionProfileEditor mode="create" />);
      expect(levelCounts()).toHaveTextContent(
        "0 Total · 0 Solo lectura · 7 Sin acceso",
      );
      await userEvent.click(radio("Productos", "Total"));
      await userEvent.click(radio("Sectores", "Solo lectura"));
      await userEvent.click(radio("Categorías", "Solo lectura"));
      expect(levelCounts()).toHaveTextContent(
        "1 Total · 2 Solo lectura · 4 Sin acceso",
      );
      await userEvent.click(applyAll("Total"));
      expect(levelCounts()).toHaveTextContent(
        "7 Total · 0 Solo lectura · 0 Sin acceso",
      );
      // Plain text: it is not announced on every click.
      expect(levelCounts()).not.toHaveAttribute("role");
      expect(levelCounts()).not.toHaveAttribute("aria-live");
    });

    it("changes one level and applies a level to every section", async () => {
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.click(radio("Productos", "Solo lectura"));
      expect(checked("Productos")).toEqual(["READ"]);
      expect(checked("Sectores")).toEqual(["NONE"]);

      await userEvent.click(applyAll("Total"));
      for (const section of SECTIONS) {
        expect(checked(section)).toEqual(["FULL"]);
      }
      await userEvent.click(applyAll("Solo lectura"));
      for (const section of SECTIONS) {
        expect(checked(section)).toEqual(["READ"]);
      }
      await userEvent.click(applyAll("Sin acceso"));
      for (const section of SECTIONS) {
        expect(checked(section)).toEqual(["NONE"]);
      }
    });

    it("warns, without blocking, about the lists Productos needs", async () => {
      const create = vi
        .spyOn(api.permissionProfiles, "create")
        .mockResolvedValue({ ...stored, creator: null });
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.click(radio("Productos", "Total"));
      expect(screen.getByRole("status")).toHaveTextContent(
        // The sheet editor also reads the options of the attributes.
        "Productos tiene acceso Total, pero Sectores, Categorías, Atributos y Etiquetas están en Sin acceso",
      );

      await userEvent.click(radio("Sectores", "Solo lectura"));
      await userEvent.click(radio("Categorías", "Solo lectura"));
      await userEvent.click(radio("Atributos", "Solo lectura"));
      await userEvent.click(radio("Etiquetas", "Total"));
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      await userEvent.click(radio("Etiquetas", "Sin acceso"));
      expect(screen.getByRole("status")).toHaveTextContent(
        "pero Etiquetas está en Sin acceso",
      );
      await userEvent.type(screen.getByLabelText("Nombre"), "Ventas");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(create).toHaveBeenCalled());
    });

    it("warns about the list filters of read-only Productos", async () => {
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.click(radio("Productos", "Solo lectura"));
      expect(screen.getByRole("status")).toHaveTextContent(
        "Productos tiene acceso Solo lectura, pero Sectores, Categorías y Etiquetas están en Sin acceso: los filtros de la lista de productos",
      );
    });

    it("warns when the Selector cannot load its filters", async () => {
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.click(radio("Selector", "Solo lectura"));
      expect(screen.getByRole("status")).toHaveTextContent(
        "Selector tiene acceso Solo lectura, pero Sectores y Categorías están en Sin acceso",
      );
    });

    it("validates the name before calling the API", async () => {
      const create = vi.spyOn(api.permissionProfiles, "create");
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.type(screen.getByLabelText("Nombre"), "   ");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(await screen.findByText("Ingrese el nombre.")).toBeInTheDocument();
      expect(screen.getByLabelText("Nombre")).toBeInvalid();
      expect(create).not.toHaveBeenCalled();
    });

    it("sends the trimmed name and the whole matrix, then goes back", async () => {
      const create = vi
        .spyOn(api.permissionProfiles, "create")
        .mockResolvedValue({ ...stored, creator: null });
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.type(screen.getByLabelText("Nombre"), "  Ventas ");
      await userEvent.click(radio("Selector", "Total"));
      await userEvent.click(radio("Usuarios", "Solo lectura"));
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(create).toHaveBeenCalledWith({
          name: "Ventas",
          permissions: { ...none, SELECTOR: "FULL", USERS: "READ" },
        }),
      );
      expect(toast.success).toHaveBeenCalledWith(
        "Perfil creado correctamente.",
        { position: "bottom-right" },
      );
      expect(router.push).toHaveBeenCalledWith("/configuraciones/perfiles");
    });

    it("sends the profile once, however often it is submitted", async () => {
      const create = vi
        .spyOn(api.permissionProfiles, "create")
        .mockResolvedValue({ ...stored, creator: null });
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.type(screen.getByLabelText("Nombre"), "Ventas");
      const save = screen.getByRole("button", { name: "Guardar" });
      await userEvent.click(save);
      await userEvent.click(save);
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(save).toBeDisabled();
      // Neither Enter in the name field nor another click sends it again.
      await userEvent.type(screen.getByLabelText("Nombre"), "{Enter}");
      await userEvent.click(save);
      expect(create).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledTimes(1);
    });

    it("attaches a duplicate name to its field", async () => {
      vi.spyOn(api.permissionProfiles, "create").mockRejectedValue(
        new ApiError(
          409,
          "Ya existe un perfil de permisos con ese nombre.",
          "name",
        ),
      );
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.type(screen.getByLabelText("Nombre"), "Asesor técnico");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(
        await screen.findByText(
          "Ya existe un perfil de permisos con ese nombre.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Nombre")).toBeInvalid();
      expect(screen.getByLabelText("Nombre")).toHaveFocus();
      expect(router.push).not.toHaveBeenCalled();
    });

    it("shows other server errors in the form", async () => {
      vi.spyOn(api.permissionProfiles, "create").mockRejectedValue(
        new ApiError(400, "Datos inválidos.", undefined, [
          "El nivel de la sección Selector debe ser Sin acceso, Solo lectura o Total.",
        ]),
      );
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.type(screen.getByLabelText("Nombre"), "X");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Datos inválidos. El nivel de la sección Selector",
      );
    });

    it("sends an expired session to the login page", async () => {
      vi.spyOn(api, "logout").mockResolvedValue(undefined);
      vi.spyOn(api.permissionProfiles, "create").mockRejectedValue(
        new ApiError(401, "La sesión expiró."),
      );
      render(<PermissionProfileEditor mode="create" />);
      await userEvent.type(screen.getByLabelText("Nombre"), "X");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith(
          expect.stringMatching(/^\/login\?/),
        ),
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("cancels back to the list", () => {
      render(<PermissionProfileEditor mode="create" />);
      expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute(
        "href",
        "/configuraciones/perfiles",
      );
    });
  });

  describe("edit", () => {
    it("loads the profile and sends only the changes", async () => {
      const get = vi
        .spyOn(api.permissionProfiles, "get")
        .mockResolvedValue(stored);
      const update = vi
        .spyOn(api.permissionProfiles, "update")
        .mockResolvedValue(stored);
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      expect(screen.getByText("Cargando perfil…")).toBeInTheDocument();
      expect(await screen.findByLabelText("Nombre")).toHaveValue(
        "Asesor técnico",
      );
      expect(get).toHaveBeenCalledWith(4, expect.any(AbortSignal));
      expect(checked("Selector")).toEqual(["READ"]);
      expect(checked("Productos")).toEqual(["NONE"]);
      expect(levelCounts()).toHaveTextContent(
        "0 Total · 3 Solo lectura · 4 Sin acceso",
      );

      await userEvent.click(radio("Productos", "Solo lectura"));
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(4, {
          permissions: { ...stored.permissions, PRODUCTS: "READ" },
        }),
      );
      expect(toast.success).toHaveBeenCalledWith(
        "Perfil actualizado correctamente.",
        { position: "bottom-right" },
      );
      expect(router.push).toHaveBeenCalledWith("/configuraciones/perfiles");
    });

    it("titles the page with the saved name while the field changes", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockResolvedValue(stored);
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      const name = await screen.findByLabelText("Nombre");
      expect(
        screen.getByText("Configuraciones / Perfiles de permisos / Editar"),
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Asesor técnico",
      );
      expect(
        screen.getByText("Modifique el nombre y los accesos de este perfil."),
      ).toBeInTheDocument();
      await userEvent.clear(name);
      await userEvent.type(name, "Asesor comercial");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Asesor técnico",
      );
    });

    it("sends only the name when only the name changed", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockResolvedValue(stored);
      const update = vi
        .spyOn(api.permissionProfiles, "update")
        .mockResolvedValue(stored);
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      const name = await screen.findByLabelText("Nombre");
      await userEvent.clear(name);
      await userEvent.type(name, "Asesor");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(update).toHaveBeenCalledWith(4, { name: "Asesor" }),
      );
    });

    it("does not call the API without changes", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockResolvedValue(stored);
      const update = vi.spyOn(api.permissionProfiles, "update");
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      await screen.findByLabelText("Nombre");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(toast.info).toHaveBeenCalledWith(
          "No hay cambios para guardar.",
          { position: "bottom-right" },
        ),
      );
      expect(update).not.toHaveBeenCalled();
      expect(router.push).toHaveBeenCalledWith("/configuraciones/perfiles");
    });

    it("does not call the API when the changes are reverted", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockResolvedValue(stored);
      const update = vi.spyOn(api.permissionProfiles, "update");
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      const name = await screen.findByLabelText("Nombre");
      await userEvent.type(name, " nuevo");
      await userEvent.click(radio("Productos", "Total"));
      await userEvent.click(applyAll("Total"));
      // Back to the stored values.
      await userEvent.clear(name);
      await userEvent.type(name, "Asesor técnico ");
      await userEvent.click(applyAll("Sin acceso"));
      for (const section of ["Selector", "Sectores", "Categorías"]) {
        await userEvent.click(radio(section, "Solo lectura"));
      }
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(toast.info).toHaveBeenCalledWith(
          "No hay cambios para guardar.",
          { position: "bottom-right" },
        ),
      );
      expect(update).not.toHaveBeenCalled();
    });

    it("attaches a duplicate name to its field and allows a retry", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockResolvedValue(stored);
      const update = vi
        .spyOn(api.permissionProfiles, "update")
        .mockRejectedValueOnce(
          new ApiError(
            409,
            "Ya existe un perfil de permisos con ese nombre.",
            "name",
          ),
        )
        .mockResolvedValue(stored);
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      const name = await screen.findByLabelText("Nombre");
      await userEvent.clear(name);
      await userEvent.type(name, "Visitante");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(
        await screen.findByText(
          "Ya existe un perfil de permisos con ese nombre.",
        ),
      ).toBeInTheDocument();
      expect(name).toBeInvalid();
      expect(name).toHaveFocus();
      expect(router.push).not.toHaveBeenCalled();

      await userEvent.clear(name);
      await userEvent.type(name, "Visitas");
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(update).toHaveBeenLastCalledWith(4, { name: "Visitas" }),
      );
      expect(update).toHaveBeenCalledTimes(2);
      expect(router.push).toHaveBeenCalledWith("/configuraciones/perfiles");
    });

    it("shows in the form a profile deleted while editing", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockResolvedValue(stored);
      vi.spyOn(api.permissionProfiles, "update").mockRejectedValue(
        new ApiError(404, "El perfil de permisos no existe."),
      );
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      await screen.findByLabelText("Nombre");
      await userEvent.click(radio("Usuarios", "Total"));
      await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("No se pudo guardar el perfil");
      expect(alert).toHaveTextContent("El perfil de permisos no existe.");
      expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
      expect(toast.success).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
    });

    it("shows a not-found state for a missing profile", async () => {
      vi.spyOn(api.permissionProfiles, "get").mockRejectedValue(
        new ApiError(404, "El perfil de permisos no existe."),
      );
      render(<PermissionProfileEditor mode="edit" profileId={99} />);
      expect(
        await screen.findByText("El perfil no existe"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Ver perfiles" }),
      ).toHaveAttribute("href", "/configuraciones/perfiles");
      expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Reintentar" }),
      ).not.toBeInTheDocument();
    });

    it("retries after a failed load", async () => {
      vi.spyOn(api.permissionProfiles, "get")
        .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."))
        .mockResolvedValue(stored);
      render(<PermissionProfileEditor mode="edit" profileId={4} />);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Sin base de datos.",
      );
      await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
      expect(await screen.findByLabelText("Nombre")).toHaveValue(
        "Asesor técnico",
      );
    });
  });
});
