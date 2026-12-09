import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { canEditCatalog } from "@/features/catalog/permissions";
import { SheetEditor } from "@/features/products/sheet-editor";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Nuevo producto" };

export default async function NewProductPage() {
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/catalogo/productos/nuevo")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!canEditCatalog(session.user.role)) {
    redirect("/catalogo/productos");
  }
  return <SheetEditor mode="create" />;
}
