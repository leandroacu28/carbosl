import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SectorsView } from "@/features/catalog/sectors-view";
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
  return <SectorsView actor={session.user} />;
}
