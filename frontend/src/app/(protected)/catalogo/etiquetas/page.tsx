import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { TagsView } from "@/features/catalog/tags-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Etiquetas" };

export default async function TagsPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/catalogo/etiquetas")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "TAGS", "READ")) {
    return <Forbidden />;
  }
  return <TagsView actor={session.user} />;
}
