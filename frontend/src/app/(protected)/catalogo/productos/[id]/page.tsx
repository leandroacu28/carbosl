import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { SheetView } from "@/features/products/sheet-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";
import { parseRouteId } from "@/lib/route-id";

export const metadata: Metadata = { title: "Ficha técnica" };

export default async function ProductSheetPage({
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
    redirect(`/login?next=${encodeURIComponent(`/catalogo/productos/${id}`)}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "PRODUCTS", "READ")) {
    return <Forbidden />;
  }
  return <SheetView actor={session.user} productId={productId} />;
}
