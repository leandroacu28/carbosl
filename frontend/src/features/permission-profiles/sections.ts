import { NAV_GROUPS } from "@/components/navigation";
import type {
  PermissionLevel,
  PermissionMap,
  PermissionSection,
} from "@/lib/api/types";

export { canManagePermissionProfiles, PROFILES_PATH } from "./access";

export const SECTION_LABELS: Record<PermissionSection, string> = {
  SELECTOR: "Selector",
  PRODUCTS: "Productos",
  SECTORS: "Sectores",
  CATEGORIES: "Categorías",
  ATTRIBUTES: "Atributos",
  TAGS: "Etiquetas",
  USERS: "Usuarios",
};

export interface SectionGroup {
  id: string;
  title: string;
  sections: readonly PermissionSection[];
}

/**
 * Sections as the form groups them: the sidebar's groups and order, taken
 * from its navigation, so moving a section in the menu moves it here too.
 * Entries without a section (Perfiles de permisos) and empty groups are left
 * out.
 */
export const SECTION_GROUPS: readonly SectionGroup[] = NAV_GROUPS.map(
  (group) => ({
    id: group.id,
    title: group.title,
    sections: group.entries.flatMap((entry) =>
      entry.section ? [entry.section] : [],
    ),
  }),
).filter((group) => group.sections.length > 0);

export const SECTIONS: readonly PermissionSection[] = SECTION_GROUPS.flatMap(
  (group) => group.sections,
);

/** In the order the form shows them, from least to most access. */
export const LEVELS: readonly PermissionLevel[] = ["NONE", "READ", "FULL"];

export const LEVEL_LABELS: Record<PermissionLevel, string> = {
  NONE: "Sin acceso",
  READ: "Solo lectura",
  FULL: "Total",
};

export function uniformPermissions(level: PermissionLevel): PermissionMap {
  return Object.fromEntries(
    SECTIONS.map((section) => [section, level]),
  ) as PermissionMap;
}

/** How many sections are at each level. */
export function countLevels(
  permissions: PermissionMap,
): Record<PermissionLevel, number> {
  const counts: Record<PermissionLevel, number> = { NONE: 0, READ: 0, FULL: 0 };
  for (const section of SECTIONS) {
    counts[permissions[section]] += 1;
  }
  return counts;
}

/** "3 total · 4 lectura"; "Sin acceso" when no section is granted. */
export function summarizePermissions(permissions: PermissionMap): string {
  const counts = countLevels(permissions);
  const parts = [
    [counts.FULL, "total"],
    [counts.READ, "lectura"],
  ] as const;
  const granted = parts
    .filter(([n]) => n > 0)
    .map(([n, text]) => `${n} ${text}`);
  return granted.length > 0 ? granted.join(" · ") : "Sin acceso";
}

type GrantedLevel = Exclude<PermissionLevel, "NONE">;

/**
 * Filters of the product list, each loading one list: the sectors
 * (useSectorOptions), the categories (useCategoryOptions) and the tag
 * dimensions (TagFilter, GET /tag-dimensions). A filter whose list the user
 * cannot read is hidden.
 */
export const PRODUCT_FILTER_SECTIONS = {
  sector: "SECTORS",
  category: "CATEGORIES",
  tags: "TAGS",
} as const satisfies Record<string, PermissionSection>;

/**
 * Lists that a screen or action reads besides its own section, so READ is
 * needed in each of them. Taken from the lookups the screens load on mount;
 * the screens hide what would fail, and the profile form warns about it.
 */
export const LOOKUPS = {
  productFilters: Object.values(PRODUCT_FILTER_SECTIONS),
  /** "Editar" and "Editar datos" (ProductDialog): the sector's categories. */
  productDialog: ["CATEGORIES"],
  /**
   * The sheet editor ("Nuevo producto", "Editar ficha", and "Nueva revisión",
   * which opens it): the sectors, the categories, the sector template
   * (GET /sectors/:id/attributes, a Sectores route) and the options of the
   * OPTION attributes (GET /attributes).
   */
  sheetEditor: ["SECTORS", "CATEGORIES", "ATTRIBUTES"],
  /** "Editar clasificación": the tag dimensions. */
  classification: ["TAGS"],
  /** The selector panel: the sectors and categories of its filters. */
  selectorFilters: ["SECTORS", "CATEGORIES"],
} as const satisfies Record<string, readonly PermissionSection[]>;

const PRODUCT_WRITES = [
  ...LOOKUPS.productFilters,
  ...LOOKUPS.productDialog,
  ...LOOKUPS.sheetEditor,
  ...LOOKUPS.classification,
];

/** Sections a granted section needs to read at each level, from LOOKUPS. */
const DEPENDENCIES: readonly {
  section: PermissionSection;
  needs: Record<GrantedLevel, readonly PermissionSection[]>;
  /** Plural subject of "necesitan leer", per granted level. */
  users: Record<GrantedLevel, string>;
}[] = [
  {
    section: "PRODUCTS",
    needs: { READ: LOOKUPS.productFilters, FULL: PRODUCT_WRITES },
    users: {
      READ: "los filtros de la lista de productos",
      FULL: "los filtros de la lista, el alta y la edición de productos",
    },
  },
  {
    section: "SELECTOR",
    needs: { READ: LOOKUPS.selectorFilters, FULL: LOOKUPS.selectorFilters },
    users: {
      READ: "los filtros del selector",
      FULL: "los filtros del selector",
    },
  },
];

/** "A", "A y B", "A, B y C". */
function joinNames(names: string[]): string {
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
}

/**
 * Warnings, not errors: the profile can still be saved, but some screens it
 * grants would fail to load their lists.
 */
export function dependencyWarnings(permissions: PermissionMap): string[] {
  return DEPENDENCIES.flatMap(({ section, needs, users }) => {
    const granted = permissions[section];
    if (granted === "NONE") return [];
    // In the order of the sections, without repeats.
    const missing = SECTIONS.filter(
      (need) => needs[granted].includes(need) && permissions[need] === "NONE",
    );
    if (missing.length === 0) return [];
    const names = joinNames(missing.map((need) => SECTION_LABELS[need]));
    const verb = missing.length === 1 ? "está" : "están";
    return [
      `${SECTION_LABELS[section]} tiene acceso ${LEVEL_LABELS[granted]}, pero ${names} ${verb} en Sin acceso: ${users[granted]} necesitan leer ${missing.length === 1 ? "esa lista" : "esas listas"}.`,
    ];
  });
}
