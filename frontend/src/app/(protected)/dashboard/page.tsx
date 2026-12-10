import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageEyebrow } from "@/components/page-eyebrow";
import { DashboardView } from "@/features/dashboard/dashboard-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Inicio" };

export default async function DashboardPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect("/login");
  }
  if (session.status === "unavailable") {
    return null;
  }

  // The board describes products, so it needs READ there (as the API does).
  const showsBoard = can(session.user, "PRODUCTS", "READ");
  return (
    <>
      <PageEyebrow section="/dashboard" />
      <h1 className="text-2xl font-semibold tracking-tight">Inicio</h1>
      <p className="mt-1 text-muted-foreground">
        Bienvenido, {session.user.username}.
      </p>
      {showsBoard ? (
        <DashboardView />
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">
          Use el menú lateral para acceder a las secciones habilitadas.
        </p>
      )}
    </>
  );
}
