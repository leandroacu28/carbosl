import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import {
  parseRevisionDraft,
  revisionDraftHref,
} from "@/features/products/revision-draft";
import { SheetEditor } from "@/features/products/sheet-editor";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";
import { parseRouteId } from "@/lib/route-id";

export const metadata: Metadata = { title: "Editar ficha técnica" };

export default async function EditSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  // A new revision draft (see revision-draft.ts) is only created on save.
  const draft = parseRevisionDraft(await searchParams);
  const productId = parseRouteId(id);
  if (productId === null) {
    notFound();
  }
  const session = await getSession();
  if (session.status === "unauthenticated") {
    // A valid draft is kept, so the user returns to it after logging in.
    const back =
      draft && draft !== "invalid"
        ? revisionDraftHref(productId, draft)
        : `/catalogo/productos/${id}/editar`;
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "PRODUCTS", "READ")) {
    return <Forbidden />;
  }
  // Readers go to the screen they can use, as does a malformed draft link.
  if (!can(session.user, "PRODUCTS", "FULL") || draft === "invalid") {
    redirect(`/catalogo/productos/${id}`);
  }
  return (
    <SheetEditor mode="edit" productId={productId} draft={draft ?? undefined} />
  );
}
