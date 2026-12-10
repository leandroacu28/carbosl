import type { AttributeBlock, SheetValue } from "@/lib/api/types";
import { isTemperatureUnit } from "@/lib/units";

const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";

/** "2014-08-29" → "29/08/2014", without going through time zones. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/** Today in the local time zone, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Chemical formulas with subscripts: "Al2O3" → "Al₂O₃". */
export function formula(name: string): string {
  return name.replace(
    /([A-Za-z)])(\d+)/g,
    (_, symbol: string, digits: string) =>
      symbol + [...digits].map((digit) => SUBSCRIPTS[Number(digit)]).join(""),
  );
}

/** Attribute name as shown on the sheet. */
export function attributeLabel(name: string, block: AttributeBlock): string {
  return block === "CHEMICAL_COMPOSITION" ? formula(name) : name;
}

/** "Not applicable" is printed without a unit. */
function withUnit(text: string, unit: string | null): string {
  return unit && text.trim() !== "--" ? `${text} ${unit}` : text;
}

/** One value as printed: "2.90 g/cm³", "-0.2 % @ 5 hs, 1665 °C". */
export function formatValue(value: SheetValue): string {
  const { attribute } = value;
  if (attribute.valueType === "OPTION") {
    return value.option?.value ?? "";
  }
  if (attribute.valueType === "SERIES") {
    return value.points
      .map((point) =>
        point.temperature === null
          ? withUnit(point.text, attribute.unit)
          : `${withUnit(point.text, attribute.unit)} @ ${point.temperature} °C`,
      )
      .join(" · ");
  }
  const text = value.text ?? "";
  const shown =
    attribute.valueType === "NUMBER" ? withUnit(text, attribute.unit) : text;
  return value.condition ? `${shown} @ ${value.condition}` : shown;
}

/** Where a temperature value sits on the thermal scale. */
export type TemperatureReading =
  | { kind: "value"; value: number }
  | { kind: "range"; min: number; max: number };

function toNumber(text: string | null): number | null {
  if (text === null || text.trim() === "") return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/**
 * The parsed temperature of a NUMBER value whose unit is °C: one value for
 * "=", "<" and ">", both ends for a range. Null for other values, "not
 * applicable" and values that were not parsed.
 */
export function temperatureReading(
  value: SheetValue,
): TemperatureReading | null {
  if (
    value.attribute.valueType !== "NUMBER" ||
    !isTemperatureUnit(value.attribute.unit)
  ) {
    return null;
  }
  const min = toNumber(value.minValue);
  const max = toNumber(value.maxValue);
  switch (value.qualifier) {
    case "EQ":
    case "GT": {
      const single = min ?? max;
      return single === null ? null : { kind: "value", value: single };
    }
    case "LT":
      return max === null ? null : { kind: "value", value: max };
    case "RANGE":
      return min === null || max === null ? null : { kind: "range", min, max };
    default:
      return null;
  }
}

/** Long texts get a text area in the editor. */
export function isLongText(name: string): boolean {
  return /descripci|caracter[ií]sticas/i.test(name);
}

/** Grain size is entered as a range of sizes. */
export function isGrainSize(name: string): boolean {
  return /granulometr[ií]a/i.test(name);
}

export const GRAIN_SIZE_HINT =
  "Indique el rango de tamaño de grano, por ejemplo 0 - 6 (grano máximo 6 mm).";

export const TYPICAL_VALUES_NOTE =
  "Los valores indicados son típicos y no deben considerarse como especificados o garantizados.";
