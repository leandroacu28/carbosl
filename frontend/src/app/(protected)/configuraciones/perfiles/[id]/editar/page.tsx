import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { PermissionProfileEditor } from "@/features/permission-profiles/permission-profile-editor";
import { canManagePermissionProfiles } from "@/features/permission-profiles/sections";
import { getSession } from "@/lib/api/server";
import { parseRouteId } from "@/lib/route-id";

export const metadata: Metadata = { title: "Editar perfil" };

export default async function EditPermissionProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profileId = parseRouteId(id);
  if (profileId === null) {
    notFound();
  }
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(
      `/login?next=${encodeURIComponent(`/configuraciones/perfiles/${id}/editar`)}`,
    );
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!canManagePermissionProfiles(session.user.role)) {
    return <Forbidden />;
  }
  return <PermissionProfileEditor mode="edit" profileId={profileId} />;
}
