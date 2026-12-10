import { PermissionLevel, PermissionSection } from '@prisma/client';

/** Level of every section, as returned to the frontend and stored in profiles. */
export type PermissionMap = Record<PermissionSection, PermissionLevel>;

/** Level that a route requires. NONE would let everybody in. */
export type RequiredLevel = Exclude<PermissionLevel, 'NONE'>;

export interface SectionRequirement {
  section: PermissionSection;
  level: RequiredLevel;
}

export const SECTIONS: readonly PermissionSection[] =
  Object.values(PermissionSection);

const RANK: Record<PermissionLevel, number> = {
  [PermissionLevel.NONE]: 0,
  [PermissionLevel.READ]: 1,
  [PermissionLevel.FULL]: 2,
};

/** Whether a granted level covers the required one (FULL includes READ). */
export function grants(
  granted: PermissionLevel,
  required: RequiredLevel,
): boolean {
  return RANK[granted] >= RANK[required];
}

export function uniformPermissions(level: PermissionLevel): PermissionMap {
  return Object.fromEntries(
    SECTIONS.map((section) => [section, level]),
  ) as PermissionMap;
}

/** Stored rows as a map; a section without a row is NONE. */
export function toPermissionMap(
  rows: readonly { section: PermissionSection; level: PermissionLevel }[],
): PermissionMap {
  const map = uniformPermissions(PermissionLevel.NONE);
  for (const { section, level } of rows) {
    map[section] = level;
  }
  return map;
}

/**
 * Whether one map covers another in every section (NONE < READ < FULL), so
 * that whoever holds the first loses nothing by handing out the second.
 */
export function dominates(
  holder: PermissionMap,
  other: PermissionMap,
): boolean {
  return SECTIONS.every(
    (section) => RANK[other[section]] <= RANK[holder[section]],
  );
}
