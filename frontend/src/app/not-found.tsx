import Link from "next/link";

import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <StatusScreen
      title="Página no encontrada"
      description="La dirección solicitada no existe."
    >
      <Button size="lg" asChild>
        <Link href="/dashboard">Ir al inicio</Link>
      </Button>
    </StatusScreen>
  );
}
