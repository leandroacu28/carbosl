"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export function ServiceUnavailable() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <StatusScreen
      title="Servicio no disponible"
      description="No se pudo conectar con el servidor o con la base de datos. Su sesión no se ha cerrado."
    >
      <Button
        size="lg"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? "Reintentando…" : "Reintentar"}
      </Button>
    </StatusScreen>
  );
}
