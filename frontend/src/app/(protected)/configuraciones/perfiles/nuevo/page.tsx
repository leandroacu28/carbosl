import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { PermissionProfileEditor } from "@/features/permission-profiles/permission-profile-editor";
import { canManagePermissionProfiles } from "@/features/permission-profiles/sections";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Nuevo perfil" };

export default async function NewPermissionProfilePage() {
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(
      `/login?next=${encodeURIComponent("/configuraciones/perfiles/nuevo")}`,
    );
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!canManagePermissionProfiles(session.user.role)) {
    return <Forbidden />;
  }
  return <PermissionProfileEditor mode="create" />;
}
