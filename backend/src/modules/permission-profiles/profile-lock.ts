import type { Prisma } from '@prisma/client';
import type { PermissionMap } from '../../common/permissions';
import { toPermissionMap } from '../../common/permissions';

/**
 * Locks a profile row until the transaction ends and returns whether it is
 * active. Assigning a profile and deactivating it both take this lock, so
 * one waits for the other: an assignment never lands on a profile that was
 * just deactivated, and a deactivation always counts the latest assignments.
 */
export async function lockProfile(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<{ isActive: boolean } | null> {
  const rows = await tx.$queryRaw<{ isActive: unknown }[]>`
    SELECT isActive FROM PermissionProfile WHERE id = ${id} FOR UPDATE`;
  const [row] = rows;
  // MySQL returns BOOLEAN columns as TINYINT(1) in raw queries.
  return row ? { isActive: Boolean(Number(row.isActive)) } : null;
}

/** Stored levels of a profile; a missing profile has no access. */
export async function profileLevels(
  client: Prisma.TransactionClient,
  id: number | null,
): Promise<PermissionMap> {
  const rows =
    id === null
      ? []
      : await client.profilePermission.findMany({
          where: { profileId: id },
          select: { section: true, level: true },
        });
  return toPermissionMap(rows);
}

/**
 * Read committed, so the reads after the lock see what the transaction that
 * held it committed.
 */
export const LOCKING_TRANSACTION = {
  isolationLevel: 'ReadCommitted',
} as const satisfies { isolationLevel: Prisma.TransactionIsolationLevel };
