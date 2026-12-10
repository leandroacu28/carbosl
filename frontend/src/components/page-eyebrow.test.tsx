import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NAV_GROUPS, navTrail } from "./navigation";
import { PageEyebrow } from "./page-eyebrow";

describe("navTrail", () => {
  it.each([
    ["/catalogo/productos", [], ["Gestión", "Productos"]],
    ["/catalogo/productos", ["Ficha"], ["Gestión", "Productos", "Ficha"]],
    ["/catalogo/selector", [], ["Gestión", "Selector"]],
    ["/catalogo/atributos", [], ["Catálogo", "Atributos"]],
    ["/catalogo/etiquetas", [], ["Catálogo", "Etiquetas"]],
    ["/configuraciones/usuarios", [], ["Configuraciones", "Usuarios"]],
    [
      "/configuraciones/perfiles/4/editar",
      [],
      ["Configuraciones", "Perfiles de permisos"],
    ],
    ["/dashboard", [], ["Inicio"]],
    ["/desconocido", [], []],
  ])("derives the trail of %s", (path, details, trail) => {
    expect(navTrail(path, details)).toEqual(trail);
  });

  it("follows the sidebar's groups, so a moved section updates", () => {
    // Every entry's eyebrow names the group that holds it in the sidebar.
    for (const group of NAV_GROUPS) {
      for (const entry of group.entries) {
        expect(navTrail(entry.href)).toEqual([group.title, entry.label]);
      }
    }
  });

  it("does not take a section for a prefix of another word", () => {
    expect(navTrail("/catalogo/productosx")).toEqual([]);
  });
});

describe("PageEyebrow", () => {
  it("shows the trail as one text before the title", () => {
    render(
      <>
        <PageEyebrow section="/catalogo/productos" details={["Ficha"]} />
        <h1>SUPERFLOW 80 FM</h1>
      </>,
    );
    const eyebrow = screen.getByText("Gestión / Productos / Ficha");
    // Uppercase is only a style; the text keeps its case for screen readers.
    expect(eyebrow.parentElement).toHaveClass("uppercase", "font-mono");
    // It is not a heading: the title stays the only one.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("renders nothing outside the menu", () => {
    const { container } = render(<PageEyebrow section="/desconocido" />);
    expect(container).toBeEmptyDOMElement();
  });
});
