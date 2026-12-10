import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { SectorTemplateView } from "@/features/catalog/sector-template-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Plantilla del sector" };

export default async function SectorTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,9}$/.test(id)) {
    notFound();
  }
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(
      `/login?next=${encodeURIComponent(`/catalogo/sectores/${id}/plantilla`)}`,
    );
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "SECTORS", "READ")) {
    return <Forbidden />;
  }
  return <SectorTemplateView actor={session.user} sectorId={Number(id)} />;
}
