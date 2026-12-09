/** Upper bound of the database ids (signed INT). */
const MAX_ID = 2_147_483_647;

/** The id of a dynamic route segment, or null when it cannot exist. */
export function parseRouteId(segment: string): number | null {
  if (!/^[1-9][0-9]{0,9}$/.test(segment)) return null;
  const id = Number(segment);
  return id <= MAX_ID ? id : null;
}
