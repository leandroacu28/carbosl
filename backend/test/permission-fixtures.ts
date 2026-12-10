import { PermissionLevel, PermissionSection } from '@prisma/client';

/**
 * What EMPLOYEE could do before permission profiles existed, as seeded by
 * the 20261210000000_permission_profiles migration: read every catalog
 * section and the selector, no access to users.
 */
export const LEGACY_EMPLOYEE_LEVELS: Record<
  PermissionSection,
  PermissionLevel
> = {
  SELECTOR: 'READ',
  PRODUCTS: 'READ',
  SECTORS: 'READ',
  CATEGORIES: 'READ',
  ATTRIBUTES: 'READ',
  TAGS: 'READ',
  USERS: 'NONE',
};

/** A permission profile as the guard selects it from the user row. */
export function profileWith(
  levels: Partial<Record<PermissionSection, PermissionLevel>>,
  isActive = true,
) {
  return {
    isActive,
    permissions: Object.entries(levels).map(([section, level]) => ({
      section: section as PermissionSection,
      level,
    })),
  };
}

export const LEGACY_EMPLOYEE_PROFILE = profileWith(LEGACY_EMPLOYEE_LEVELS);
