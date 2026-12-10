import { cn } from "@/lib/utils";

/**
 * The fixed scale every temperature is drawn on, in °C. Flat steps, no
 * gradient: steel gray for the cold end, through amber and orange, to the
 * dark red of the hottest refractories.
 */
export const THERMAL_SCALE = {
  min: 0,
  max: 2000,
  ticks: [0, 500, 1000, 1500, 2000],
  steps: [
    "#64748b",
    "#78716c",
    "#92400e",
    "#b45309",
    "#d97706",
    "#ea580c",
    "#f97316",
    "#dc2626",
    "#b91c1c",
    "#7f1d1d",
  ],
} as const;

/** Where a temperature falls on the scale, 0–100 %; outside values clamp. */
export function scalePercent(value: number): number {
  const { min, max } = THERMAL_SCALE;
  const clamped = Math.min(max, Math.max(min, value));
  return ((clamped - min) / (max - min)) * 100;
}

/** "1870", "1532,5": up to one decimal, without thousands separators. */
export function formatDegrees(value: number): string {
  return value.toLocaleString("es-AR", {
    maximumFractionDigits: 1,
    useGrouping: false,
  });
}

export interface Bounds {
  min: number | null;
  max: number | null;
}

/** "1700 a 1870 °C", "1870 °C", "desde 1600 °C", "hasta 1800 °C". */
export function describeRange({ min, max }: Bounds): string {
  if (min !== null && max !== null) {
    return min === max
      ? `${formatDegrees(min)} °C`
      : `${formatDegrees(min)} a ${formatDegrees(max)} °C`;
  }
  if (min !== null) return `desde ${formatDegrees(min)} °C`;
  if (max !== null) return `hasta ${formatDegrees(max)} °C`;
  return "sin límites";
}

type ThermalScaleProps = { className?: string } & (
  | {
      /** A single temperature, marked with a needle. */
      value: number;
      /** Text above the needle; the value by default. */
      label?: string;
    }
  | {
      /** The temperatures available, marked with a bracket. */
      range: { min: number; max: number };
      /** The bounds typed by the user, highlighted over the bracket. */
      selected?: Bounds;
      /** What the range is, for the label: "Rango disponible" by default. */
      rangeName?: string;
    }
);

/** "Escala térmica: 1870 °C de 2000 °C" or "Rango disponible: …". */
export function thermalScaleLabel(props: ThermalScaleProps): string {
  if ("value" in props) {
    return `Escala térmica: ${formatDegrees(props.value)} °C de ${formatDegrees(THERMAL_SCALE.max)} °C`;
  }
  const available = `${props.rangeName ?? "Rango disponible"}: ${describeRange(props.range)}`;
  const { selected } = props;
  return selected && (selected.min !== null || selected.max !== null)
    ? `${available}; seleccionado: ${describeRange(selected)}`
    : available;
}

/**
 * A temperature on the fixed 0–2000 °C scale: a needle at a value (sheet) or
 * a bracket over a range (selector). Decorative parts are hidden; the whole
 * reads as one image with a text label.
 */
export function ThermalScale(props: ThermalScaleProps) {
  const label = thermalScaleLabel(props);
  return (
    <div
      role="img"
      aria-label={label}
      data-slot="thermal-scale"
      className={cn("w-full max-w-sm min-w-40 select-none", props.className)}
    >
      {"value" in props ? (
        <ValueMark value={props.value} label={props.label} />
      ) : (
        <RangeMark range={props.range} selected={props.selected} />
      )}
      <Steps />
      <Ticks />
    </div>
  );
}

/** The bar itself: flat steps with thin gaps and rounded ends. */
function Steps() {
  return (
    <div className="flex h-2.5 gap-[2px]">
      {THERMAL_SCALE.steps.map((color) => (
        <span
          key={color}
          className="flex-1 first:rounded-l-full last:rounded-r-full"
          style={{ backgroundColor: color }}
        />
      ))}
    </div>
  );
}

/**
 * Labels under the bar. Each one is shifted by its own position, so the
 * first starts at the left edge and the last ends at the right one.
 */
function Ticks() {
  return (
    <div className="relative mt-1 h-3.5 font-mono text-[10px] leading-none text-muted-foreground tabular-nums">
      {THERMAL_SCALE.ticks.map((tick) => {
        const left = scalePercent(tick);
        return (
          <span
            key={tick}
            className="absolute top-0 whitespace-nowrap"
            style={{ left: `${left}%`, transform: `translateX(-${left}%)` }}
          >
            {formatDegrees(tick)}
            {tick === THERMAL_SCALE.max && " °C"}
          </span>
        );
      })}
    </div>
  );
}

/** The value above a needle that crosses the bar. */
function ValueMark({ value, label }: { value: number; label?: string }) {
  const left = scalePercent(value);
  return (
    <div className="relative h-5" data-position={left}>
      <span
        className="absolute top-0 font-mono text-[11px] leading-none font-semibold whitespace-nowrap text-foreground tabular-nums"
        style={{ left: `${left}%`, transform: `translateX(-${left}%)` }}
      >
        {label ?? `${formatDegrees(value)} °C`}
      </span>
      {/* Needle: from under the label (6px) through the bar (10px), plus 3px. */}
      <span
        data-slot="thermal-needle"
        className="absolute top-3.5 z-10 h-[19px] w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-background"
        style={{ left: `${left}%` }}
      />
    </div>
  );
}

/** A thin bracket for the available range, a thick one for the selection. */
function RangeMark({
  range,
  selected,
}: {
  range: { min: number; max: number };
  selected?: Bounds;
}) {
  const from = scalePercent(range.min);
  const to = scalePercent(range.max);
  const chosen =
    selected && (selected.min !== null || selected.max !== null)
      ? {
          from: scalePercent(selected.min ?? THERMAL_SCALE.min),
          to: scalePercent(selected.max ?? THERMAL_SCALE.max),
        }
      : null;
  return (
    <div className="relative mb-1 h-2.5">
      {/* Available: a bracket with end ticks pointing at the bar. */}
      <span
        data-slot="thermal-available"
        className="absolute bottom-0 h-2 min-w-1 rounded-t-[2px] border-x-2 border-t-2 border-primary/70"
        style={{ left: `${from}%`, width: `${Math.max(0, to - from)}%` }}
      />
      {chosen && (
        <span
          data-slot="thermal-selected"
          className="absolute bottom-0 h-1 min-w-1 rounded-full bg-primary"
          style={{
            left: `${chosen.from}%`,
            width: `${Math.max(0, chosen.to - chosen.from)}%`,
          }}
        />
      )}
    </div>
  );
}
