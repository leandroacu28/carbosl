import type { AttributeBlock, AttributeValueType } from "@/lib/api/types";

/** In the order of the technical sheet. */
export const BLOCKS: readonly AttributeBlock[] = [
  "HEADER",
  "CHEMICAL_COMPOSITION",
  "PHYSICAL_PROPERTIES",
  "OTHER",
];

export const BLOCK_LABELS: Record<AttributeBlock, string> = {
  HEADER: "Encabezado",
  CHEMICAL_COMPOSITION: "Composición química",
  PHYSICAL_PROPERTIES: "Propiedades físicas",
  OTHER: "Otros datos",
};

export const VALUE_TYPES: readonly AttributeValueType[] = [
  "TEXT",
  "OPTION",
  "NUMBER",
  "SERIES",
];

export const VALUE_TYPE_LABELS: Record<AttributeValueType, string> = {
  TEXT: "Texto",
  OPTION: "Lista de opciones",
  NUMBER: "Numérico",
  SERIES: "Serie por temperatura",
};

export function isBlock(value: string): value is AttributeBlock {
  return (BLOCKS as readonly string[]).includes(value);
}

export function isValueType(value: string): value is AttributeValueType {
  return (VALUE_TYPES as readonly string[]).includes(value);
}
