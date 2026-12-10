import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { SheetEditor } from "@/features/products/sheet-editor";
import { can } from "@/lib/access";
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
  if (!can(session.user, "PRODUCTS", "READ")) {
    return <Forbidden />;
  }
  // Readers go to the screen they can use.
  if (!can(session.user, "PRODUCTS", "FULL")) {
    redirect("/catalogo/productos");
  }
  return <SheetEditor mode="create" />;
}
