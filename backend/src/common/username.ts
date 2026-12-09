/**
 * ASCII only. The database collation ignores accents and character width, so a
 * wider alphabet would let different strings (and rate-limit keys) reach the
 * same account.
 */
export const USERNAME_PATTERN = /^[a-z0-9._-]{1,64}$/;

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}
