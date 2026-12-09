import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/app-config";

/** Running-bond brick courses. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-6 text-primary dark:text-ring", className)}
    >
      <rect x="2" y="3" width="12" height="5" rx="1" />
      <rect x="16" y="3" width="6" height="5" rx="1" />
      <rect x="2" y="9.5" width="6" height="5" rx="1" />
      <rect x="10" y="9.5" width="12" height="5" rx="1" />
      <rect x="2" y="16" width="12" height="5" rx="1" />
      <rect x="16" y="16" width="6" height="5" rx="1" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="text-lg font-semibold tracking-wide">{APP_NAME}</span>
    </span>
  );
}
