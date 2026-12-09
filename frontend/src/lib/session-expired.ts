/**
 * Query flag telling the login page that the API rejected the session, so it
 * must not bounce back on a session the server-side check still accepts.
 * Kept out of the client hook module so server components can import it.
 */
export const SESSION_EXPIRED_PARAM = "expired";
