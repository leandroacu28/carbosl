import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, type User } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { isValidId } from '../../common/ids';
import type { Page } from '../../common/page-query.dto';
import {
  dominates,
  type PermissionMap,
  toPermissionMap,
} from '../../common/permissions';
import { escapeLike, searchTerms } from '../../common/search';
import { normalizeUsername } from '../../common/username';
import { PrismaService } from '../../prisma/prisma.service';
import { PasswordService } from '../auth/password.service';
import { PermissionsService } from '../permission-profiles/permissions.service';
import {
  LOCKING_TRANSACTION,
  lockProfile,
  profileLevels,
} from '../permission-profiles/profile-lock';
import type { CreateUserDto } from './dto/create-user.dto';
import type { ListUsersDto } from './dto/list-users.dto';
import type { UpdateUserDto } from './dto/update-user.dto';

const USER_REFERENCE = { select: { id: true, username: true } } as const;

/** Public fields. The password hash must never be selected here. */
const USER_VIEW = {
  id: true,
  firstName: true,
  lastName: true,
  dni: true,
  username: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  permissionProfile: { select: { id: true, name: true, isActive: true } },
  creator: USER_REFERENCE,
  updater: USER_REFERENCE,
} as const satisfies Prisma.UserSelect;

export type UserView = Prisma.UserGetPayload<{ select: typeof USER_VIEW }>;

/** Who created or last edited a user, by name, for its information. */
const AUDIT_USER = {
  select: { id: true, firstName: true, lastName: true, username: true },
} as const;

/** One user with the names of its creator and last editor. */
const USER_DETAIL = {
  ...USER_VIEW,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.UserSelect;

export type UserDetail = Prisma.UserGetPayload<{
  select: typeof USER_DETAIL;
}>;

export type UserPage = Page<UserView>;

/** A profile that can be given to an employee. */
export interface AssignableProfile {
  id: number;
  name: string;
}

export interface UpdateResult {
  user: UserDetail;
  /** Only present when the password changed. */
  passwordHash?: string;
}

/**
 * Roles that each role may create, edit and assign. An EMPLOYEE only gets
 * here with FULL in the USERS section of its profile.
 */
const MANAGEABLE_ROLES: Record<Role, readonly Role[]> = {
  [Role.MASTER]: [Role.ADMIN, Role.EMPLOYEE],
  [Role.ADMIN]: [Role.EMPLOYEE],
  [Role.EMPLOYEE]: [Role.EMPLOYEE],
};

/**
 * Fields that users may not change on their own account. The profile is
 * included so that an EMPLOYEE cannot raise its own permissions.
 */
const SELF_LOCKED_FIELDS = [
  'username',
  'role',
  'isActive',
  'permissionProfileId',
] as const;

const DUPLICATE_MESSAGES = {
  username: 'Ya existe un usuario con ese nombre de usuario.',
  dni: 'Ya existe un usuario con ese DNI.',
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly permissions: PermissionsService,
  ) {}

  findById(id: number): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { username: normalizeUsername(username) },
    });
  }

  /** An EMPLOYEE only sees EMPLOYEE users. */
  async list(
    viewer: AuthUser,
    { page, pageSize, search, role }: ListUsersDto,
  ): Promise<UserPage> {
    if (viewer.role === Role.EMPLOYEE) {
      if (role !== undefined && role !== Role.EMPLOYEE) {
        return { items: [], total: 0, page, pageSize };
      }
      role = Role.EMPLOYEE;
    }
    const where: Prisma.UserWhereInput = { ...searchFilter(search), role };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_VIEW,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  /** MASTER and ADMIN users do not exist for an EMPLOYEE viewer. */
  async get(viewer: AuthUser, id: number): Promise<UserDetail> {
    const user = isValidId(id)
      ? await this.prisma.user.findUnique({
          where: { id },
          select: USER_DETAIL,
        })
      : null;
    if (
      !user ||
      (viewer.role === Role.EMPLOYEE && user.role !== Role.EMPLOYEE)
    ) {
      throw this.notFound();
    }
    return user;
  }

  /**
   * Active profiles that the actor may assign, by name: all of them for
   * MASTER and ADMIN, and for an EMPLOYEE only those that grant no more than
   * its own levels, the same check that create and update apply.
   */
  async assignableProfiles(actor: AuthUser): Promise<AssignableProfile[]> {
    const [actorLevels, profiles] = await Promise.all([
      this.levelsOf(actor),
      this.prisma.permissionProfile.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          permissions: { select: { section: true, level: true } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return profiles
      .filter(
        ({ permissions }) =>
          !actorLevels || dominates(actorLevels, toPermissionMap(permissions)),
      )
      .map(({ id, name }) => ({ id, name }));
  }

  async create(actor: AuthUser, dto: CreateUserDto): Promise<UserView> {
    this.assertManageable(actor, dto.role);
    const permissionProfileId = requiredProfile(
      dto.role,
      dto.permissionProfileId ?? null,
    );
    const actorLevels = await this.levelsOf(actor);
    const passwordHash = await this.passwords.hash(dto.password);
    return this.writeWithProfile(permissionProfileId, actorLevels, (tx) =>
      tx.user.create({
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          dni: dto.dni,
          username: dto.username,
          passwordHash,
          role: dto.role,
          permissionProfileId,
          isActive: dto.isActive ?? true,
          creatorUserId: actor.id,
        },
        select: USER_VIEW,
      }),
    );
  }

  async update(
    actor: AuthUser,
    id: number,
    dto: UpdateUserDto,
  ): Promise<UpdateResult> {
    const target = isValidId(id)
      ? await this.prisma.user.findUnique({
          where: { id },
          select: {
            username: true,
            role: true,
            isActive: true,
            permissionProfileId: true,
          },
        })
      : null;
    if (!target) {
      throw this.notFound();
    }
    this.assertCanUpdate(actor, id, target, dto);

    if (Object.values(dto).every((value) => value === undefined)) {
      return { user: await this.get(actor, id) };
    }
    const self = id === actor.id;
    const actorLevels = self ? null : await this.levelsOf(actor);
    if (
      actorLevels &&
      !dominates(
        actorLevels,
        await profileLevels(this.prisma, target.permissionProfileId),
      )
    ) {
      throw new ForbiddenException(
        'No puede modificar a un empleado con más permisos que los suyos.',
      );
    }
    // The own account cannot change role nor profile (SELF_LOCKED_FIELDS).
    const next = self ? undefined : nextProfile(target, dto);

    const passwordHash =
      dto.password === undefined
        ? undefined
        : await this.passwords.hash(dto.password);
    const profile = {
      firstName: dto.firstName,
      lastName: dto.lastName,
      dni: dto.dni,
      passwordHash,
      updaterUserId: actor.id,
    };
    // Conditional on the role and profile that were authorized: after a
    // concurrent change the write matches no row instead of reaching a
    // protected user.
    const write = (tx: Prisma.TransactionClient) =>
      tx.user.updateMany({
        where: {
          id,
          role: target.role,
          permissionProfileId: target.permissionProfileId,
        },
        data: next
          ? {
              ...profile,
              username: dto.username,
              role: dto.role,
              isActive: dto.isActive,
              permissionProfileId: next.profileId,
            }
          : profile,
      });
    const { count } = next?.check
      ? await this.writeWithProfile(next.profileId, actorLevels, write)
      : await this.mapDuplicates(() => write(this.prisma));
    if (count === 0) {
      throw new ConflictException(
        'El usuario fue modificado por otra persona. Actualice la lista e inténtelo nuevamente.',
      );
    }
    return { user: await this.get(actor, id), passwordHash };
  }

  private assertCanUpdate(
    actor: AuthUser,
    id: number,
    target: UpdateTarget,
    dto: UpdateUserDto,
  ): void {
    if (id === actor.id) {
      // Keeps users, the single MASTER included, from locking themselves out.
      const changesLocked = SELF_LOCKED_FIELDS.some(
        (field) => dto[field] !== undefined && dto[field] !== target[field],
      );
      if (changesLocked) {
        throw new ForbiddenException(
          'No puede modificar su propio usuario, rol, estado ni perfil de permisos.',
        );
      }
      return;
    }
    this.assertManageable(actor, target.role);
    if (dto.role !== undefined) {
      this.assertManageable(actor, dto.role);
    }
  }

  /**
   * Levels of an EMPLOYEE actor, read from the database like the guard does;
   * null for MASTER and ADMIN, who are not limited by them.
   */
  private async levelsOf(actor: AuthUser): Promise<PermissionMap | null> {
    return actor.role === Role.EMPLOYEE
      ? this.permissions.effective(actor)
      : null;
  }

  /**
   * Writes a user that gets a profile. The profile row stays locked until the
   * write commits, so it cannot be deactivated in between; it must be active
   * and, for an EMPLOYEE actor, grant no more than the actor has.
   */
  private writeWithProfile<T>(
    profileId: number | null,
    actorLevels: PermissionMap | null,
    write: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (profileId === null) {
      return this.mapDuplicates(() => write(this.prisma));
    }
    return this.mapDuplicates(() =>
      this.prisma.$transaction(async (tx) => {
        const profile = await lockProfile(tx, profileId);
        if (!profile?.isActive) {
          throw invalidProfile(
            'El perfil de permisos no existe o está inactivo.',
          );
        }
        if (
          actorLevels &&
          !dominates(actorLevels, await profileLevels(tx, profileId))
        ) {
          throw new ForbiddenException({
            message:
              'No puede asignar un perfil de permisos con más permisos que los suyos.',
            field: 'permissionProfileId',
          });
        }
        return write(tx);
      }, LOCKING_TRANSACTION),
    );
  }

  private assertManageable(actor: AuthUser, role: Role): void {
    if (!MANAGEABLE_ROLES[actor.role].includes(role)) {
      throw new ForbiddenException(
        'No tiene permisos para administrar usuarios con ese rol.',
      );
    }
  }

  /** Relies on the unique indexes, so there is no check-then-write race. */
  private async mapDuplicates<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      const field = duplicateField(error);
      if (!field) {
        throw error;
      }
      throw new ConflictException({
        message: DUPLICATE_MESSAGES[field],
        field,
      });
    }
  }

  private notFound(): NotFoundException {
    return new NotFoundException('El usuario no existe.');
  }
}

type UpdateTarget = Pick<
  User,
  'username' | 'role' | 'isActive' | 'permissionProfileId'
>;

/**
 * Profile that the user ends with after an update, and whether it must be
 * checked: when it changes, when the user becomes an EMPLOYEE and when an
 * EMPLOYEE is reactivated. Promoting to MASTER or ADMIN clears it.
 */
function nextProfile(
  target: UpdateTarget,
  dto: UpdateUserDto,
): { profileId: number | null; check: boolean } {
  const role = dto.role ?? target.role;
  const requested =
    dto.permissionProfileId !== undefined
      ? dto.permissionProfileId
      : role === Role.EMPLOYEE
        ? target.permissionProfileId
        : null;
  return {
    profileId: requiredProfile(role, requested),
    check:
      role === Role.EMPLOYEE &&
      (requested !== target.permissionProfileId ||
        role !== target.role ||
        (dto.isActive === true && !target.isActive)),
  };
}

/** EMPLOYEE users need a profile; MASTER and ADMIN may not have one. */
function requiredProfile(role: Role, profileId: number | null): number | null {
  if (role !== Role.EMPLOYEE) {
    if (profileId !== null) {
      throw invalidProfile(
        'Solo los empleados pueden tener un perfil de permisos.',
      );
    }
    return null;
  }
  if (profileId === null) {
    throw invalidProfile('Debe asignar un perfil de permisos al empleado.');
  }
  return profileId;
}

function invalidProfile(message: string): BadRequestException {
  return new BadRequestException({ message, field: 'permissionProfileId' });
}

/** Every term must match some field, so a full name can be searched. */
function searchFilter(search: string | undefined): Prisma.UserWhereInput {
  return {
    AND: searchTerms(search).map((term) => {
      const contains = escapeLike(term);
      const conditions: Prisma.UserWhereInput[] = [
        { firstName: { contains } },
        { lastName: { contains } },
        { username: { contains } },
      ];
      // DNIs are stored without dots but usually typed with them.
      const dni = term.replaceAll('.', '');
      if (/^[0-9]+$/.test(dni)) {
        conditions.push({ dni: { contains: dni } });
      }
      return { OR: conditions };
    }),
  };
}

/** MySQL reports an index name; other databases report the column list. */
function duplicateField(
  error: unknown,
): keyof typeof DUPLICATE_MESSAGES | undefined {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return undefined;
  }
  const target: unknown = error.meta?.target;
  const words = [target]
    .flat()
    .join(' ')
    .split(/[^A-Za-z0-9]+/);
  return (['username', 'dni'] as const).find((field) => words.includes(field));
}
