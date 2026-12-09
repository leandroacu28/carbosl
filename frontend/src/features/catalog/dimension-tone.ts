/**
 * Pill colors for classification tags, one per dimension. Picked by the
 * dimension's id, so a dimension keeps its color on every page (selector,
 * product sheet) whatever other dimensions are shown beside it. They repeat
 * past the last one.
 */
const DIMENSION_TONES = [
  "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-200",
  "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200",
  "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-200",
] as const;

/** The Tailwind classes that color the tags of a dimension. */
export function dimensionTone(dimensionId: number): string {
  const index =
    (((dimensionId - 1) % DIMENSION_TONES.length) + DIMENSION_TONES.length) %
    DIMENSION_TONES.length;
  return DIMENSION_TONES[index]!;
}
