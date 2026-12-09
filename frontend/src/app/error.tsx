"use client";

import { useEffect } from "react";

import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      title="Se produjo un error inesperado"
      description="No se pudo mostrar esta página. Inténtelo nuevamente."
    >
      <Button size="lg" onClick={() => retry()}>
        Reintentar
      </Button>
    </StatusScreen>
  );
}
