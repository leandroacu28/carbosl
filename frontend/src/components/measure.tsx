import { displayUnit } from "@/lib/units";

/** "Not applicable" on the sheets; it is shown without a unit. */
const NOT_APPLICABLE = "--";

interface MeasureProps {
  /** The value as printed: "1870", "> 99", "1700 – 1870". */
  value: string | number;
  /** Null or empty when the value has no unit. */
  unit?: string | null;
  className?: string;
}

/**
 * A technical value: the number in tabular monospace, the unit smaller and
 * muted beside it. The two parts are separated by a real space, so the text
 * reads naturally ("1870 °C") for screen readers and when copied.
 */
export function Measure({ value, unit, className }: MeasureProps) {
  const text = String(value).trim();
  const shownUnit =
    unit && unit.trim() !== "" && text !== NOT_APPLICABLE
      ? displayUnit(unit)
      : null;
  return (
    <span data-slot="measure" className={className}>
      <span className="font-mono text-[1.05em] font-medium tabular-nums">
        {text}
      </span>
      {shownUnit && (
        <>
          {/* Non-breaking, so the unit never wraps away from its value. */}
          {" "}
          <span className="text-[0.8em] font-normal text-muted-foreground">
            {shownUnit}
          </span>
        </>
      )}
    </span>
  );
}
