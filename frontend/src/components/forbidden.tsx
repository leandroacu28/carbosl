import Link from "next/link";

import { Button } from "@/components/ui/button";

/** Shown by pages that the signed-in user's role or permissions do not open. */
export function Forbidden() {
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-xl font-semibold">No tiene permiso</h1>
      <p className="text-muted-foreground">
        Sus permisos no le permiten acceder a esta página.
      </p>
      <Button size="lg" asChild>
        <Link href="/dashboard">Ir al inicio</Link>
      </Button>
    </section>
  );
}
