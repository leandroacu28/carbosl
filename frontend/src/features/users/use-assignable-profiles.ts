"use client";

import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";

/**
 * The active profiles that the signed-in user may give to an employee: all
 * of them for MASTER and ADMIN, those within its own levels for an EMPLOYEE.
 * Nothing is loaded while `enabled` is false.
 */
export function useAssignableProfiles(enabled: boolean) {
  return useResource(enabled ? api.users.assignableProfiles : null);
}
