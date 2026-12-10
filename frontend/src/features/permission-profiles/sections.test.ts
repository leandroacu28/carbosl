import { describe, expect, it } from "vitest";

import { NAV_GROUPS } from "@/components/navigation";
import type { PermissionMap, Role } from "@/lib/api/types";
import {
  canManagePermissionProfiles,
  countLevels,
  dependencyWarnings,
  LOOKUPS,
  SECTION_GROUPS,
  SECTION_LABELS,
  SECTIONS,
  summarizePermissions,
  uniformPermissions,
} from "./sections";

const with_ = (changes: Partial<PermissionMap>): PermissionMap => ({
  ...uniformPermissions("NONE"),
  ...changes,
});

describe("canManagePermissionProfiles", () => {
  it.each<[Role, boolean]>([
    ["MASTER", true],
    ["ADMIN", true],
    ["EMPLOYEE", false],
  ])("%s: %s", (role, allowed) => {
    expect(canManagePermissionProfiles(role)).toBe(allowed);
  });
});

describe("SECTION_GROUPS", () => {
  it("follows the sidebar's groups and order", () => {
    expect(SECTION_GROUPS).toEqual([
      {
        id: "management",
        title: "Gestión",
        sections: ["SELECTOR", "PRODUCTS", "SECTORS", "CATEGORIES"],
      },
      { id: "catalog", title: "Catálogo", sections: ["ATTRIBUTES", "TAGS"] },
      // Perfiles de permisos has no section of its own.
      { id: "settings", title: "Configuraciones", sections: ["USERS"] },
    ]);
  });

  it("lists every section exactly once", () => {
    expect([...SECTIONS].sort()).toEqual(Object.keys(SECTION_LABELS).sort());
  });

  it("labels each section as the sidebar does", () => {
    for (const entry of NAV_GROUPS.flatMap((group) => group.entries)) {
      if (entry.section) {
        expect(SECTION_LABELS[entry.section]).toBe(entry.label);
      }
    }
  });
});

describe("countLevels", () => {
  it("counts the sections at each level", () => {
    expect(
      countLevels(with_({ SELECTOR: "FULL", PRODUCTS: "READ", TAGS: "READ" })),
    ).toEqual({ FULL: 1, READ: 2, NONE: 4 });
  });
});

describe("summarizePermissions", () => {
  it("counts the full and read sections", () => {
    expect(
      summarizePermissions(
        with_({ SELECTOR: "FULL", PRODUCTS: "FULL", TAGS: "READ" }),
      ),
    ).toBe("2 total · 1 lectura");
    expect(summarizePermissions(uniformPermissions("FULL"))).toBe("7 total");
    expect(summarizePermissions(uniformPermissions("READ"))).toBe("7 lectura");
    expect(summarizePermissions(uniformPermissions("NONE"))).toBe("Sin acceso");
  });
});

describe("dependencyWarnings", () => {
  it("warns when Productos is Total without the lists its form loads", () => {
    expect(
      dependencyWarnings(with_({ PRODUCTS: "FULL", CATEGORIES: "READ" })),
    ).toEqual([
      "Productos tiene acceso Total, pero Sectores, Atributos y Etiquetas están en Sin acceso: los filtros de la lista, el alta y la edición de productos necesitan leer esas listas.",
    ]);
  });

  it("warns for read-only Productos, whose list filters load the lists", () => {
    expect(dependencyWarnings(with_({ PRODUCTS: "READ" }))).toEqual([
      "Productos tiene acceso Solo lectura, pero Sectores, Categorías y Etiquetas están en Sin acceso: los filtros de la lista de productos necesitan leer esas listas.",
    ]);
  });

  it("does not need Atributos to read products", () => {
    expect(
      dependencyWarnings(
        with_({
          PRODUCTS: "READ",
          SECTORS: "READ",
          CATEGORIES: "READ",
          TAGS: "READ",
        }),
      ),
    ).toEqual([]);
  });

  it("needs Atributos to write products, for the sheet editor's options", () => {
    expect(
      dependencyWarnings(
        with_({
          PRODUCTS: "FULL",
          SECTORS: "READ",
          CATEGORIES: "READ",
          TAGS: "READ",
        }),
      ),
    ).toEqual([
      "Productos tiene acceso Total, pero Atributos está en Sin acceso: los filtros de la lista, el alta y la edición de productos necesitan leer esa lista.",
    ]);
  });

  it("warns about exactly what the screens hide", () => {
    // The warnings and the gates read the same lists.
    const full = new Set([
      ...LOOKUPS.productFilters,
      ...LOOKUPS.productDialog,
      ...LOOKUPS.sheetEditor,
      ...LOOKUPS.classification,
    ]);
    for (const section of full) {
      expect(
        dependencyWarnings(
          with_({
            PRODUCTS: "FULL",
            SECTORS: "READ",
            CATEGORIES: "READ",
            ATTRIBUTES: "READ",
            TAGS: "READ",
            [section]: "NONE",
          }),
        ),
      ).toHaveLength(1);
    }
    expect(full).toEqual(
      new Set(["SECTORS", "CATEGORIES", "ATTRIBUTES", "TAGS"]),
    );
  });

  it.each([
    ["READ", "Solo lectura"],
    ["FULL", "Total"],
  ] as const)(
    "warns when the Selector (%s) cannot load its filters",
    (level, label) => {
      expect(
        dependencyWarnings(with_({ SELECTOR: level, SECTORS: "READ" })),
      ).toEqual([
        `Selector tiene acceso ${label}, pero Categorías está en Sin acceso: los filtros del selector necesitan leer esa lista.`,
      ]);
    },
  );

  it("does not warn for a Selector without access", () => {
    expect(dependencyWarnings(with_({ SECTORS: "READ" }))).toEqual([]);
  });

  it("lists every warning that applies", () => {
    expect(
      dependencyWarnings(with_({ PRODUCTS: "READ", SELECTOR: "READ" })),
    ).toHaveLength(2);
  });
});
