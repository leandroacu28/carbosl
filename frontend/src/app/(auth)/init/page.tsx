import type { Metadata } from "next";

import { InitPanel } from "@/features/setup/init-panel";

export const metadata: Metadata = { title: "Inicialización" };

export default function InitPage() {
  return <InitPanel />;
}
