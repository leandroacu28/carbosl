import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { CategoriesView } from "@/features/catalog/categories-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Categorías" };

export default async function CategoriesPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/catalogo/categorias")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "CATEGORIES", "READ")) {
    return <Forbidden />;
  }
  return <CategoriesView actor={session.user} />;
}
