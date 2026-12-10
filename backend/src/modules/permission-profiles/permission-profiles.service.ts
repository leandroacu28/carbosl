import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { isValidId } from '../../common/ids';
import type { Page } from '../../common/page-query.dto';
import {
  type PermissionMap,
  SECTIONS,
  toPermissionMap,
} from '../../common/permissions';
import { escapeLike, searchTerms } from '../../common/search';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AUDIT_REFERENCES,
  AUDIT_USER,
  isDuplicate,
  isMissingRow,
} from '../catalog/catalog-errors';
import type {
  CreatePermissionProfileDto,
  ListPermissionProfilesDto,
  UpdatePermissionProfileDto,
} from './dto/permission-profile.dto';
import { LOCKING_TRANSACTION, lockProfile } from './profile-lock';

const PERMISSIONS = { select: { section: true, level: true } } as const;

const PROFILE_ROW = {
  id: true,
  name: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  ...AUDIT_REFERENCES,
  permissions: PERMISSIONS,
} as const satisfies Prisma.PermissionProfileSelect;

/**
 * A single profile: the row plus the names of its creator and last editor.
 * The list keeps the lighter references.
 */
const PROFILE_DETAIL_ROW = {
  ...PROFILE_ROW,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.PermissionProfileSelect;

type ProfileRow = Prisma.PermissionProfileGetPayload<{
  select: typeof PROFILE_ROW;
}>;
type ProfileDetailRow = Prisma.PermissionProfileGetPayload<{
  select: typeof PROFILE_DETAIL_ROW;
}>;

/** The stored rows are returned as a map with every section. */
type WithPermissionMap<T> = Omit<T, 'permissions'> & {
  permissions: PermissionMap;
};

export type PermissionProfileView = WithPermissionMap<ProfileRow>;
export type PermissionProfileDetailView = WithPermissionMap<ProfileDetailRow>;

@Injectable()
export class PermissionProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    page,
    pageSize,
    search,
    isActive,
  }: ListPermissionProfilesDto): Promise<Page<PermissionProfileView>> {
    const where: Prisma.PermissionProfileWhereInput = {
      isActive,
      AND: searchTerms(search).map((term) => ({
        name: { contains: escapeLike(term) },
      })),
    };
    const [rows, total] = await Promise.all([
      this.prisma.permissionProfile.findMany({
        where,
        select: PROFILE_ROW,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.permissionProfile.count({ where }),
    ]);
    return { items: rows.map(toView), total, page, pageSize };
  }

  async get(id: number): Promise<PermissionProfileDetailView> {
    const profile = isValidId(id)
      ? await this.prisma.permissionProfile.findUnique({
          where: { id },
          select: PROFILE_DETAIL_ROW,
        })
      : null;
    if (!profile) {
      throw notFound();
    }
    return toView(profile);
  }

  async create(
    actor: AuthUser,
    dto: CreatePermissionProfileDto,
  ): Promise<PermissionProfileView> {
    const profile = await mapErrors(() =>
      this.prisma.permissionProfile.create({
        data: {
          name: dto.name,
          isActive: dto.isActive ?? true,
          creatorUserId: actor.id,
          // One row per section, NONE included, so the matrix is explicit.
          permissions: {
            create: SECTIONS.map((section) => ({
              section,
              level: dto.permissions[section],
            })),
          },
        },
        select: PROFILE_ROW,
      }),
    );
    return toView(profile);
  }

  async update(
    actor: AuthUser,
    id: number,
    dto: UpdatePermissionProfileDto,
  ): Promise<PermissionProfileDetailView> {
    const current = await this.get(id);
    if (
      dto.name === undefined &&
      dto.isActive === undefined &&
      dto.permissions === undefined
    ) {
      return current;
    }
    const { permissions } = dto;
    const write = (tx: Prisma.TransactionClient) =>
      tx.permissionProfile.update({
        where: { id },
        data: {
          name: dto.name,
          isActive: dto.isActive,
          updaterUserId: actor.id,
          // Nested in the same statement, so the matrix and the row change
          // together.
          permissions: permissions && {
            upsert: SECTIONS.map((section) => ({
              where: { profileId_section: { profileId: id, section } },
              create: { section, level: permissions[section] },
              update: { level: permissions[section] },
            })),
          },
        },
        select: PROFILE_DETAIL_ROW,
      });
    const profile = await mapErrors(() =>
      dto.isActive === false && current.isActive
        ? // Locked like an assignment, so no employee gets the profile
          // between the count and the write.
          this.prisma.$transaction(async (tx) => {
            await lockProfile(tx, id);
            await assertUnused(tx, id);
            return write(tx);
          }, LOCKING_TRANSACTION)
        : write(this.prisma),
    );
    return toView(profile);
  }
}

/** Active employees would lose every access with an inactive profile. */
async function assertUnused(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  const users = await tx.user.count({
    where: { permissionProfileId: id, role: Role.EMPLOYEE, isActive: true },
  });
  if (users > 0) {
    throw new ConflictException({
      message:
        users === 1
          ? 'No se puede desactivar el perfil porque lo usa 1 empleado activo. Asígnele otro perfil antes de desactivarlo.'
          : `No se puede desactivar el perfil porque lo usan ${users} empleados activos. Asígneles otro perfil antes de desactivarlo.`,
      field: 'isActive',
    });
  }
}

function toView<T extends { permissions: ProfileRow['permissions'] }>(
  profile: T,
): WithPermissionMap<T> {
  return { ...profile, permissions: toPermissionMap(profile.permissions) };
}

async function mapErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      throw new ConflictException({
        message: 'Ya existe un perfil de permisos con ese nombre.',
        field: 'name',
      });
    }
    if (isMissingRow(error)) {
      throw notFound();
    }
    throw error;
  }
}

function notFound(): NotFoundException {
  return new NotFoundException('El perfil de permisos no existe.');
}
