import { Prisma } from '@prisma/client';

/** Write that hit a unique index. */
export function isDuplicate(error: unknown): boolean {
  return hasCode(error, 'P2002');
}

/**
 * Unique index hit by a duplicate write. MySQL reports the index name, e.g.
 * Attribute_name_key; other databases report the column list.
 */
export function duplicateIndex(error: unknown): string {
  const target: unknown =
    error instanceof Prisma.PrismaClientKnownRequestError
      ? error.meta?.target
      : undefined;
  return [target].flat().join(',');
}

/** Write that referenced a missing row (foreign key). */
export function isMissingReference(error: unknown): boolean {
  return hasCode(error, 'P2003');
}

/** Update of a row that no longer exists. */
export function isMissingRow(error: unknown): boolean {
  return hasCode(error, 'P2025');
}

function hasCode(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

export const AUDIT_REFERENCES = {
  creator: { select: { id: true, username: true } },
  updater: { select: { id: true, username: true } },
} as const;

/** Who created or last edited a record, by name, for its information. */
export const AUDIT_USER = {
  select: { id: true, firstName: true, lastName: true, username: true },
} as const;
