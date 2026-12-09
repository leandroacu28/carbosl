import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { canEditCatalog } from "@/features/catalog/permissions";
import { SheetEditor } from "@/features/products/sheet-editor";
import { getSession } from "@/lib/api/server";
import { parseRouteId } from "@/lib/route-id";

export const metadata: Metadata = { title: "Editar ficha técnica" };

export default async function EditSheetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = parseRouteId(id);
  if (productId === null) {
    notFound();
  }
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(
      `/login?next=${encodeURIComponent(`/catalogo/productos/${id}/editar`)}`,
    );
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!canEditCatalog(session.user.role)) {
    redirect(`/catalogo/productos/${id}`);
  }
  return <SheetEditor mode="edit" productId={productId} />;
}
