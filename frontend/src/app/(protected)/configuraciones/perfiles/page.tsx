import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { PermissionProfilesView } from "@/features/permission-profiles/permission-profiles-view";
import { canManagePermissionProfiles } from "@/features/permission-profiles/sections";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Perfiles de permisos" };

export default async function PermissionProfilesPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/configuraciones/perfiles")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!canManagePermissionProfiles(session.user.role)) {
    return <Forbidden />;
  }
  return <PermissionProfilesView />;
}
