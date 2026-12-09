/**
 * Parses the numeric values of the technical sheets as they are printed:
 * "71", "2.90", "-0.2", "> 99", "< 0.5", "--", "5.0 - 6.5" or "0 / -0.1".
 * The bounds are what the product selector filters on; the original text is
 * what the sheet shows.
 *
 * Pure on purpose: the selector reuses it to read the filters.
 *
 * Text pasted from PDFs or word processors is normalized first: the Unicode
 * minus (−) and en/em dashes (–, —) read as "-", and ".5" reads as "0.5".
 *
 * A comma is always the decimal separator, as on the sheets: "1,500" is
 * 1.5, not fifteen hundred. Thousands separators are not supported.
 */

export type NumericQualifier = 'EQ' | 'LT' | 'GT' | 'RANGE' | 'NOT_APPLICABLE';

export interface ParsedNumber {
  qualifier: NumericQualifier;
  /** Decimal as a string, to keep the precision. Null when unbounded. */
  min: string | null;
  max: string | null;
}

/** Matches the DECIMAL(14,4) columns. */
const MAX_INTEGER_DIGITS = 10;
const MAX_DECIMALS = 4;

const NUMBER = String.raw`[-+]?\d+(?:[.,]\d+)?`;
const SINGLE = new RegExp(`^(${NUMBER})$`);
const BOUND = new RegExp(`^([<>])\\s*(${NUMBER})$`);
const RANGE = new RegExp(`^(${NUMBER})\\s*[-/]\\s*(${NUMBER})$`);
const NOT_APPLICABLE = '--';

export class NumericValueError extends Error {}

export function parseNumericValue(input: string): ParsedNumber {
  const text = normalize(input);
  if (text === NOT_APPLICABLE) {
    return { qualifier: 'NOT_APPLICABLE', min: null, max: null };
  }
  const single = SINGLE.exec(text);
  if (single) {
    const value = toDecimal(single[1]!);
    return { qualifier: 'EQ', min: value, max: value };
  }
  const bound = BOUND.exec(text);
  if (bound) {
    const value = toDecimal(bound[2]!);
    return bound[1] === '>'
      ? { qualifier: 'GT', min: value, max: null }
      : { qualifier: 'LT', min: null, max: value };
  }
  const range = RANGE.exec(text);
  if (range) {
    const [a, b] = [toDecimal(range[1]!), toDecimal(range[2]!)];
    const [min, max] = Number(a) <= Number(b) ? [a, b] : [b, a];
    return { qualifier: 'RANGE', min, max };
  }
  throw new NumericValueError(
    'Ingrese un número (71), un límite (> 99, < 0.5), un rango (5.0 - 6.5) o -- si no corresponde.',
  );
}

function normalize(input: string): string {
  return (
    input
      .trim()
      // Unicode minus, en dash and em dash.
      .replace(/[−–—]/g, '-')
      // ".5" to "0.5", but not the second dot of "1..2".
      .replace(/(^|[^\d.])\.(\d)/g, '$10.$2')
  );
}

/** Normalizes "2,90" to "2.90" and "+5" to "5", and checks the precision. */
function toDecimal(raw: string): string {
  const value = raw.replace(',', '.').replace(/^\+/, '');
  const [integer = '', decimals = ''] = value.replace('-', '').split('.');
  if (integer.replace(/^0+(?=\d)/, '').length > MAX_INTEGER_DIGITS) {
    throw new NumericValueError('El número es demasiado grande.');
  }
  if (decimals.length > MAX_DECIMALS) {
    throw new NumericValueError(
      `El número no puede tener más de ${MAX_DECIMALS} decimales.`,
    );
  }
  // "-0" and "-0.0" are zero.
  return Number(value) === 0 ? value.replace('-', '') : value;
}
