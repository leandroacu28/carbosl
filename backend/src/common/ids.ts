/** Upper bound of the id columns (signed INT). */
export const MAX_ID = 2_147_483_647;

export function isValidId(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= MAX_ID;
}
