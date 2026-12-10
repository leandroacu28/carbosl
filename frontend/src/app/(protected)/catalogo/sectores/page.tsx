import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { SectorsView } from "@/features/catalog/sectors-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Sectores" };

export default async function SectorsPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/catalogo/sectores")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "SECTORS", "READ")) {
    return <Forbidden />;
  }
  return <SectorsView actor={session.user} />;
}
