import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { PermissionSection } from '@prisma/client';
import { AttributesController } from '../../modules/catalog/attributes.controller';
import { CategoriesController } from '../../modules/catalog/categories.controller';
import { ProductsController } from '../../modules/catalog/products.controller';
import { SectorTemplatesController } from '../../modules/catalog/sector-templates.controller';
import { SectorsController } from '../../modules/catalog/sectors.controller';
import { SelectorController } from '../../modules/catalog/selector.controller';
import {
  TagDimensionsController,
  TagsController,
} from '../../modules/catalog/tags.controller';
import { DashboardController } from '../../modules/dashboard/dashboard.controller';
import { PermissionProfilesController } from '../../modules/permission-profiles/permission-profiles.controller';
import { UsersController } from '../../modules/users/users.controller';
import { ROLES_KEY, SECTION_KEY } from '../decorators';
import type { SectionRequirement } from '../permissions';

/** Every route of a controller with its HTTP method and metadata. */
function routes(controller: Type) {
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => ({ name, handler: prototype[name] }))
    .filter(
      ({ handler }) =>
        typeof handler === 'function' &&
        Reflect.getMetadata(PATH_METADATA, handler) !== undefined,
    )
    .map(({ name, handler }) => ({
      name: `${controller.name}.${name}`,
      method: Reflect.getMetadata(METHOD_METADATA, handler as object) as
        RequestMethod | undefined,
      section: (Reflect.getMetadata(SECTION_KEY, handler as object) ??
        Reflect.getMetadata(SECTION_KEY, controller)) as
        SectionRequirement | undefined,
    }));
}

/** Reads sent with POST because their filters are structured. */
const POST_READS = ['SelectorController.search'];

/** Reads that only serve writing, so they need FULL. */
const FULL_READS = ['UsersController.assignableProfiles'];

describe('section coverage', () => {
  const expected: [Type, PermissionSection][] = [
    [SectorsController, PermissionSection.SECTORS],
    [SectorTemplatesController, PermissionSection.SECTORS],
    [CategoriesController, PermissionSection.CATEGORIES],
    [AttributesController, PermissionSection.ATTRIBUTES],
    [ProductsController, PermissionSection.PRODUCTS],
    [TagDimensionsController, PermissionSection.TAGS],
    [TagsController, PermissionSection.TAGS],
    [SelectorController, PermissionSection.SELECTOR],
    [UsersController, PermissionSection.USERS],
    [DashboardController, PermissionSection.PRODUCTS],
  ];

  it.each(expected)('protects every route of %p', (controller, section) => {
    const found = routes(controller);
    expect(found.length).toBeGreaterThan(0);
    for (const route of found) {
      const reads =
        (route.method === RequestMethod.GET &&
          !FULL_READS.includes(route.name)) ||
        POST_READS.includes(route.name);
      expect({ route: route.name, ...route.section }).toEqual({
        route: route.name,
        section,
        level: reads ? 'READ' : 'FULL',
      });
    }
  });

  it('keeps profiles for MASTER and ADMIN only, outside the sections', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, PermissionProfilesController),
    ).toEqual(['ADMIN']);
    for (const route of routes(PermissionProfilesController)) {
      expect(route.section).toBeUndefined();
    }
  });
});
