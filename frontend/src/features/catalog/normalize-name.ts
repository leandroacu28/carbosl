/**
 * Reduces a name to the form the database compares (utf8mb4_unicode_ci):
 * without case, accents or surrounding spaces.
 */
export function normalizeName(text: string): string {
  return text
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}
