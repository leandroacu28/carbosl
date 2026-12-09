import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { canManageUsers } from "@/features/users/permissions";
import { UsersView } from "@/features/users/users-view";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Usuarios" };

export default async function UsersPage() {
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect(`/login?next=${encodeURIComponent("/configuraciones/usuarios")}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!canManageUsers(session.user.role)) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-xl font-semibold">No tiene permiso</h1>
        <p className="text-muted-foreground">
          Su rol no permite acceder a esta página.
        </p>
        <Button size="lg" asChild>
          <Link href="/dashboard">Ir al inicio</Link>
        </Button>
      </section>
    );
  }
  return <UsersView actor={session.user} />;
}
