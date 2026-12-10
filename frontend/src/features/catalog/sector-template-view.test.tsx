import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/lib/api/client";
import type {
  AttributeSummary,
  SectorTemplate,
  TemplateRow,
} from "@/lib/api/types";
import { admin, employee, sessionUser } from "@/test/session-users";
import { SectorTemplateView } from "./sector-template-view";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));


const summary = (
  id: number,
  name: string,
  block: AttributeSummary["block"],
  overrides: Partial<AttributeSummary> = {},
): AttributeSummary => ({
  id,
  name,
  unit: null,
  block,
  valueType: "NUMBER",
  filterable: false,
  isActive: true,
  ...overrides,
});

const descripcion = summary(1, "Descripción", "HEADER", { valueType: "TEXT" });
const liga = summary(2, "Liga", "HEADER", { valueType: "OPTION" });
const densidad = summary(3, "Densidad aparente", "PHYSICAL_PROPERTIES", {
  unit: "g/cm³",
});
const cocido = summary(4, "Cocido a", "HEADER", { unit: "ºC" });
const al2o3 = summary(5, "Al2O3", "CHEMICAL_COMPOSITION", { unit: "%" });

const row = (
  attribute: AttributeSummary,
  position: number,
  required = false,
): TemplateRow => ({ attribute, position, required });

const templateOf = (...items: TemplateRow[]): SectorTemplate => ({
  sector: { id: 7, name: "Terminados Aglomerados", isActive: true },
  items,
});

// The density comes first in the template, but is shown in its block.
const initial = templateOf(row(densidad, 1), row(descripcion, 2, true), row(liga, 3));

describe("SectorTemplateView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    for (const mock of [router.replace, toast.success, toast.error]) {
      mock.mockReset();
    }
    vi.spyOn(api.templates, "get").mockResolvedValue(initial);
    vi.spyOn(api.templates, "available").mockResolvedValue([cocido, al2o3]);
  });

  /** Attribute names in the order shown in a block. */
  function names(block: string) {
    return section(block)
      .getAllByRole("row")
      .slice(1)
      .map((tr) => (tr as HTMLTableRowElement).cells[0]!.textContent);
  }

  function section(name: string) {
    return within(screen.getByRole("region", { name: new RegExp(`^${name}`) }));
  }

  it("groups the attributes by block, in template order", async () => {
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    expect(screen.getByText("Cargando plantilla…")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", {
        name: "Plantilla de Terminados Aglomerados",
      }),
    ).toBeInTheDocument();
    const regions = screen.getAllByRole("region");
    expect(regions.map((region) => region.getAttribute("aria-labelledby"))).toEqual([
      "template-HEADER",
      "template-PHYSICAL_PROPERTIES",
    ]);
    const header = section("Encabezado");
    expect(names("Encabezado")).toEqual(["Descripción", "Liga"]);
    expect(header.getByLabelText("Obligatorio: Descripción")).toBeChecked();
    expect(section("Propiedades físicas").getByText("g/cm³")).toBeInTheDocument();
    expect(api.templates.get).toHaveBeenCalledWith(7, expect.any(AbortSignal));
  });

  it("is read-only for EMPLOYEE", async () => {
    render(<SectorTemplateView actor={employee} sectorId={7} />);
    await screen.findByRole("heading", { name: /^Plantilla de/ });
    expect(
      screen.queryByRole("form", { name: "Agregar atributo" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Subir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(section("Encabezado").getByText("Sí")).toBeInTheDocument();
    expect(api.templates.available).not.toHaveBeenCalled();
  });

  it("lets an EMPLOYEE with FULL in Sectores edit it", async () => {
    const editor = sessionUser(
      { id: 4, username: "editor", role: "EMPLOYEE" },
      { SECTORS: "FULL" },
    );
    render(<SectorTemplateView actor={editor} sectorId={7} />);
    expect(
      await screen.findByRole("form", { name: "Agregar atributo" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
    expect(api.templates.available).toHaveBeenCalled();
  });

  it("shows a load error with a retry, but no retry for an unknown sector", async () => {
    vi.mocked(api.templates.get)
      .mockRejectedValueOnce(new ApiError(503, "Sin base de datos."))
      .mockRejectedValueOnce(new ApiError(404, "El sector no existe."));
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin base de datos.");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("El sector no existe.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reintentar" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a sectores" })).toHaveAttribute(
      "href",
      "/catalogo/sectores",
    );
  });

  it("adds an attribute and refreshes the available ones", async () => {
    const add = vi
      .spyOn(api.templates, "add")
      .mockResolvedValue(templateOf(...initial.items, row(cocido, 4, true)));
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    const select = await screen.findByRole("combobox", {
      name: "Atributo a agregar",
    });
    const submit = screen.getByRole("button", { name: "Agregar" });
    expect(submit).toBeDisabled();
    await waitFor(() => expect(select).toBeEnabled());
    expect(
      within(select).getByRole("group", { name: "Encabezado" }),
    ).toHaveTextContent("Cocido a (ºC)");

    vi.mocked(api.templates.available).mockResolvedValue([al2o3]);
    await userEvent.selectOptions(select, "Cocido a (ºC)");
    await userEvent.click(screen.getByLabelText("Obligatorio"));
    await userEvent.click(submit);
    expect(add).toHaveBeenCalledWith(7, 4, true);
    expect(await section("Encabezado").findByText("Cocido a")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(
      "Cocido a se agregó a la plantilla.",
    );
    await waitFor(() => expect(api.templates.available).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(within(select).queryByText("Cocido a (ºC)")).not.toBeInTheDocument(),
    );
    expect(select).toHaveValue("");
    expect(screen.getByLabelText("Obligatorio")).not.toBeChecked();
  });

  it("reports when the available attributes cannot load, and retries", async () => {
    vi.mocked(api.templates.available).mockRejectedValueOnce(
      new ApiError(503, "Sin base de datos."),
    );
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    const select = await screen.findByRole("combobox", {
      name: "Atributo a agregar",
    });
    expect(
      await within(select).findByText("Atributos no disponibles"),
    ).toBeInTheDocument();
    expect(select).toBeDisabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Reintentar atributos" }),
    );
    await waitFor(() => expect(select).toBeEnabled());
  });

  it("moves an attribute within its block and keeps the focus on it", async () => {
    const reorder = vi
      .spyOn(api.templates, "reorder")
      .mockResolvedValue(templateOf(row(densidad, 1), row(liga, 2), row(descripcion, 3, true)));
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    await screen.findByRole("heading", { name: /^Plantilla de/ });
    expect(screen.getByRole("button", { name: "Subir Descripción" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bajar Liga" })).toBeDisabled();
    // Alone in its block.
    expect(
      screen.getByRole("button", { name: "Bajar Densidad aparente" }),
    ).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Subir Liga" }));
    // The whole template, in the order shown.
    expect(reorder).toHaveBeenCalledWith(7, [2, 1, 3]);
    await waitFor(() =>
      expect(names("Encabezado")).toEqual(["Liga", "Descripción"]),
    );
    // Liga is now first, so its "Subir" is disabled and "Bajar" gets the focus.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Bajar Liga" })).toHaveFocus(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Liga se movió arriba.");
  });

  it("changes whether an attribute is required", async () => {
    const setRequired = vi
      .spyOn(api.templates, "setRequired")
      .mockResolvedValue(templateOf(row(densidad, 1, true), row(descripcion, 2, true), row(liga, 3)));
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    const checkbox = await screen.findByLabelText("Obligatorio: Densidad aparente");
    await userEvent.click(checkbox);
    expect(setRequired).toHaveBeenCalledWith(7, 3, true);
    await waitFor(() => expect(checkbox).toBeChecked());
  });

  it("asks before removing an attribute", async () => {
    const remove = vi
      .spyOn(api.templates, "remove")
      .mockResolvedValue(templateOf(row(densidad, 1), row(descripcion, 2, true)));
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    await userEvent.click(await screen.findByRole("button", { name: "Quitar Liga" }));
    let dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/¿Quitar Liga de la plantilla/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
    expect(remove).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Quitar Liga" }));
    dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Quitar" }));
    expect(remove).toHaveBeenCalledWith(7, 2);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(section("Encabezado").queryByText("Liga")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: /^Plantilla de/ }),
      ).toHaveFocus(),
    );
  });

  it("reloads the template when someone else changed it", async () => {
    vi.spyOn(api.templates, "reorder").mockRejectedValue(
      new ApiError(409, "La plantilla fue modificada por otra persona."),
    );
    let finishReload: (template: SectorTemplate) => void = () => {};
    render(<SectorTemplateView actor={admin} sectorId={7} />);
    const up = await screen.findByRole("button", { name: "Subir Liga" });
    vi.mocked(api.templates.get).mockImplementation(
      () => new Promise((resolve) => (finishReload = resolve)),
    );
    await userEvent.click(up);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "La plantilla fue modificada por otra persona.",
      ),
    );
    await waitFor(() => expect(api.templates.get).toHaveBeenCalledTimes(2));
    // The stale rows stay visible but cannot be edited until the reload ends.
    expect(screen.getByRole("button", { name: "Subir Liga" })).toBeDisabled();
    expect(screen.getByLabelText("Obligatorio: Liga")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Quitar Liga" })).toBeDisabled();
    finishReload(initial);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Subir Liga" })).toBeEnabled(),
    );
  });
});
