import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <Badge variant={active ? "success" : "destructive"}>
      {active ? "Activo" : "Inactivo"}
    </Badge>
  );
}

export function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  );
}

// Keeps the actions reachable while the table scrolls sideways.
export const STICKY_ACTIONS = "sticky right-0 border-l bg-card text-center";

export const MISSING = "—";
