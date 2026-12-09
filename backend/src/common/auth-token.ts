import { createHash } from 'node:crypto';

export const AUTH_COOKIE = 'erp_token';

export interface JwtPayload {
  /** User id. */
  sub: number;
  /** Fingerprint of the password hash the token was issued for. */
  pwd: string;
}

/**
 * Ties a token to the current password: changing the password changes the
 * fingerprint, which invalidates every older token without extra storage.
 */
export function passwordFingerprint(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}
