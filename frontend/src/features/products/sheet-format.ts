import type { AttributeBlock, SheetValue } from "@/lib/api/types";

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
  return name.replace(/([A-Za-z)])(\d+)/g, (_, symbol: string, digits: string) =>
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

/** One value as printed: "2.90 g/cm³", "-0.2 % @ 5 hs, 1665 ºC". */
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
          : `${withUnit(point.text, attribute.unit)} @ ${point.temperature} ºC`,
      )
      .join(" · ");
  }
  const text = value.text ?? "";
  const shown =
    attribute.valueType === "NUMBER" ? withUnit(text, attribute.unit) : text;
  return value.condition ? `${shown} @ ${value.condition}` : shown;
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
