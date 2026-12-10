import { navTrail } from "@/components/navigation";
import { cn } from "@/lib/utils";

interface PageEyebrowProps {
  /** Path of the page's section, e.g. "/catalogo/productos". */
  section: string;
  /** Segments after the section, e.g. ["Ficha"]. */
  details?: readonly string[];
  className?: string;
}

/**
 * Small "blueprint" label above a page title: an orange bar and the page's
 * place in the menu, e.g. "GESTIÓN / PRODUCTOS". The group comes from the
 * sidebar's navigation, never from the page. It is plain text (not a heading)
 * so the h1 stays the page title.
 */
export function PageEyebrow({ section, details, className }: PageEyebrowProps) {
  const trail = navTrail(section, details);
  if (trail.length === 0) return null;
  return (
    <p
      data-slot="page-eyebrow"
      className={cn(
        "mb-1 flex items-center gap-2 font-mono text-[11px] leading-none tracking-[0.18em] text-muted-foreground uppercase",
        className,
      )}
    >
      <span aria-hidden="true" className="h-[3px] w-5 shrink-0 bg-primary" />
      {/* One text node, so it reads (and is found) as a whole. */}
      <span>{trail.join(" / ")}</span>
    </p>
  );
}
