import {
  HouseIcon,
  LayersIcon,
  ListFilterIcon,
  PackageIcon,
  type LucideIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  TagIcon,
  TagsIcon,
  UsersIcon,
} from "lucide-react";

import {
  canManagePermissionProfiles,
  PROFILES_PATH,
} from "@/features/permission-profiles/access";
import { type Access, can } from "@/lib/access";
import type { PermissionSection } from "@/lib/api/types";

/**
 * The app's sections as the sidebar groups them. The sidebar draws its menu
 * from here and the page headers take their eyebrow ("Gestión / Productos")
 * from here, so moving a section to another group updates both.
 */

export interface NavEntry {
  href: string;
  label: string;
  icon: LucideIcon;
  /**
   * The permission section the entry opens, if any. The permission profile
   * form groups and orders its sections from here.
   */
  section?: PermissionSection;
  /** Whether the user may open the section; the sidebar hides it otherwise. */
  visible: (user: Access) => boolean;
}

export interface NavGroup {
  id: string;
  title: string;
  entries: readonly NavEntry[];
}

/** The entry of a permission section, shown to whoever can read it. */
function sectionEntry(
  section: PermissionSection,
  entry: Omit<NavEntry, "section" | "visible">,
): NavEntry {
  return {
    ...entry,
    section,
    visible: (user: Access) => can(user, section, "READ"),
  };
}

/** The home page, outside every group and open to everybody. */
export const HOME_ENTRY: NavEntry = {
  href: "/dashboard",
  label: "Inicio",
  icon: HouseIcon,
  visible: () => true,
};

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    // The day-to-day work: finding and keeping products.
    id: "management",
    title: "Gestión",
    entries: [
      sectionEntry("SELECTOR", {
        href: "/catalogo/selector",
        label: "Selector",
        icon: ListFilterIcon,
      }),
      sectionEntry("PRODUCTS", {
        href: "/catalogo/productos",
        label: "Productos",
        icon: PackageIcon,
      }),
      sectionEntry("SECTORS", {
        href: "/catalogo/sectores",
        label: "Sectores",
        icon: LayersIcon,
      }),
      sectionEntry("CATEGORIES", {
        href: "/catalogo/categorias",
        label: "Categorías",
        icon: TagsIcon,
      }),
    ],
  },
  {
    // The vocabulary the products are described with.
    id: "catalog",
    title: "Catálogo",
    entries: [
      sectionEntry("ATTRIBUTES", {
        href: "/catalogo/atributos",
        label: "Atributos",
        icon: SlidersHorizontalIcon,
      }),
      sectionEntry("TAGS", {
        href: "/catalogo/etiquetas",
        label: "Etiquetas",
        icon: TagIcon,
      }),
    ],
  },
  {
    id: "settings",
    title: "Configuraciones",
    entries: [
      sectionEntry("USERS", {
        href: "/configuraciones/usuarios",
        label: "Usuarios",
        icon: UsersIcon,
      }),
      {
        href: PROFILES_PATH,
        label: "Perfiles de permisos",
        icon: ShieldCheckIcon,
        visible: (user) => canManagePermissionProfiles(user.role),
      },
    ],
  },
];

/** Whether the path is the entry's page or one below it. */
export function isWithin(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The trail of a page: its group (if any) and its section, then the given
 * details, e.g. ["Gestión", "Productos", "Ficha"]. Empty when the path
 * belongs to no section.
 */
export function navTrail(
  pathname: string,
  details: readonly string[] = [],
): string[] {
  if (isWithin(pathname, HOME_ENTRY.href)) {
    return [HOME_ENTRY.label, ...details];
  }
  for (const group of NAV_GROUPS) {
    const entry = group.entries.find((item) => isWithin(pathname, item.href));
    if (entry) return [group.title, entry.label, ...details];
  }
  return [];
}
