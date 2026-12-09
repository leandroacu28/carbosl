import type { Metadata } from "next";
import { redirect } from "next/navigation";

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

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Inicio</h1>
      <p className="mt-1 text-muted-foreground">
        Bienvenido, {session.user.username}.
      </p>
      <section
        aria-labelledby="empty-title"
        className="mt-6 rounded-xl border border-dashed p-8 text-center sm:p-12"
      >
        <h2 id="empty-title" className="font-medium">
          Aún no hay módulos disponibles
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Los módulos del sistema aparecerán aquí cuando estén habilitados.
        </p>
      </section>
    </>
  );
}
