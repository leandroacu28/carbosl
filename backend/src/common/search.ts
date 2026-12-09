/**
 * Splits a search into the words that must all match. Repeated words add
 * nothing but a slower query.
 */
export function searchTerms(search: string | undefined): string[] {
  return [...new Set(search?.split(/\s+/).filter(Boolean))];
}

/** Prisma does not escape LIKE wildcards, and names may contain "_" or "%". */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, '\\$&');
}
