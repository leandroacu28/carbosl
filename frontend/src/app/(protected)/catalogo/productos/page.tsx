import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import { ProductsView } from "@/features/products/products-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Productos" };

export default async function ProductsPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/catalogo/productos")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "PRODUCTS", "READ")) {
    return <Forbidden />;
  }
  return <ProductsView actor={session.user} />;
}
