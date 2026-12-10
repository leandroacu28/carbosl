import { isAdministrator } from "@/lib/access";
import type { Role } from "@/lib/api/types";

// Kept apart from sections.ts: the sidebar's navigation needs these, and
// sections.ts reads the navigation to group the form, so importing them from
// there would be a cycle.

export const PROFILES_PATH = "/configuraciones/perfiles";

/** Mirrors the API: only MASTER and ADMIN manage permission profiles. */
export function canManagePermissionProfiles(role: Role): boolean {
  return isAdministrator(role);
}
