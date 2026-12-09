/**
 * Date and time as read in Argentina, e.g. "02/12/2026, 08:30". The time zone
 * is fixed so every user, and every test run, sees the same time.
 */
const DATE_TIME = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "America/Argentina/Buenos_Aires",
});

export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

/**
 * "First Last", or the username when the user has no names (the initial
 * MASTER user, for example).
 */
export function displayName(user: {
  username: string;
  firstName?: string | null;
  lastName?: string | null;
}): string {
  const name = [user.firstName, user.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return name || user.username;
}
