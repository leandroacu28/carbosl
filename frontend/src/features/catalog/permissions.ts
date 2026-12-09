import type { Role } from "@/lib/api/types";

/** Mirrors the API: everyone reads the catalog, MASTER and ADMIN edit it. */
export function canEditCatalog(role: Role): boolean {
  return role === "MASTER" || role === "ADMIN";
}
