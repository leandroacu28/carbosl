import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { UsersView } from "@/features/users/users-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Usuarios" };

export default async function UsersPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/configuraciones/usuarios")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "USERS", "READ")) {
    return <Forbidden />;
  }
  return <UsersView actor={session.user} />;
}
