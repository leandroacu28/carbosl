import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { AttributesView } from "@/features/catalog/attributes-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Atributos" };

export default async function AttributesPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/catalogo/atributos")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "ATTRIBUTES", "READ")) {
    return <Forbidden />;
  }
  return <AttributesView actor={session.user} />;
}
