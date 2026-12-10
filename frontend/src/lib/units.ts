/**
 * The data writes degrees with the masculine ordinal ("ºC"); "°C" is the
 * degree sign. Both, with or without a space, mean degrees Celsius.
 */
const CELSIUS = /^[º°]\s*C$/i;

/**
 * Whether a unit is a temperature. Only the whole unit counts: "cal/g/ºC"
 * and "1/ºC x 10-6" mention degrees but are not temperatures.
 */
export function isTemperatureUnit(unit: string | null | undefined): boolean {
  return unit != null && CELSIUS.test(unit.trim());
}

/** The unit as shown and read aloud: the ordinal "º" becomes "°". */
export function displayUnit(unit: string): string {
  return unit.trim().replace(/º(?=\s*[CF]\b)/g, "°");
}
