import { cn } from "@/lib/utils";

/** The refractory-brick T, sized against the wordmark's font size. */
function BrickT() {
  return (
    <svg
      viewBox="0 0 100 92"
      aria-hidden="true"
      // The negative margin tucks "ermia" under the T's right arm.
      className="-mr-[0.3em] h-[1.2em] w-auto shrink-0"
    >
      <rect x="0" y="0" width="32" height="16" rx="2" fill="#c2410c" />
      <rect x="34" y="0" width="32" height="16" rx="2" fill="#ea580c" />
      <rect x="68" y="0" width="32" height="16" rx="2" fill="#c2410c" />
      <rect x="34" y="19" width="32" height="16" rx="2" fill="#9a3412" />
      <rect x="34" y="38" width="32" height="16" rx="2" fill="#ea580c" />
      <rect x="34" y="57" width="32" height="16" rx="2" fill="#c2410c" />
      <rect x="34" y="76" width="32" height="16" rx="2" fill="#9a3412" />
    </svg>
  );
}

/** The flame that replaces the dot of the i. */
function Flame() {
  return (
    <svg
      viewBox="0 0 20 30"
      aria-hidden="true"
      className="absolute top-[-0.08em] left-1/2 h-[0.3em] w-auto -translate-x-1/2"
    >
      <path d="M10 0 C20 11 22 20 10 30 C-2 20 0 11 10 0 Z" fill="#ea580c" />
      <path d="M10 14 C15 19 15 24 10 29 C5 24 5 19 10 14 Z" fill="#fbbf24" />
    </svg>
  );
}

/**
 * The Termia wordmark: a brick T, then "ermia" with a flame for the dot of
 * the i. Size it with a font-size class; its color follows the text color.
 */
export function TermiaLogo({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Termia"
      className={cn(
        "inline-flex items-baseline leading-none font-semibold tracking-wide",
        className,
      )}
    >
      <BrickT />
      <span aria-hidden="true">
        erm
        {/* A dotless i, so the flame is the only dot. */}
        <span className="relative inline-block">
          ı
          <Flame />
        </span>
        a
      </span>
    </span>
  );
}
