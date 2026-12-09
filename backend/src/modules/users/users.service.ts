import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, type User } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { isValidId } from '../../common/ids';
import type { Page } from '../../common/page-query.dto';
import { escapeLike, searchTerms } from '../../common/search';
import { normalizeUsername } from '../../common/username';
import { PrismaService } from '../../prisma/prisma.service';
import { PasswordService } from '../auth/password.service';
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

export interface UpdateResult {
  user: UserDetail;
  /** Only present when the password changed. */
  passwordHash?: string;
}

/** Roles that each role may create, edit and assign. */
const MANAGEABLE_ROLES: Record<Role, readonly Role[]> = {
  [Role.MASTER]: [Role.ADMIN, Role.EMPLOYEE],
  [Role.ADMIN]: [Role.EMPLOYEE],
  [Role.EMPLOYEE]: [],
};

/** Fields that users may not change on their own account. */
const SELF_LOCKED_FIELDS = ['username', 'role', 'isActive'] as const;

const DUPLICATE_MESSAGES = {
  username: 'Ya existe un usuario con ese nombre de usuario.',
  dni: 'Ya existe un usuario con ese DNI.',
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  findById(id: number): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { username: normalizeUsername(username) },
    });
  }

  async list({
    page,
    pageSize,
    search,
    role,
  }: ListUsersDto): Promise<UserPage> {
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

  async get(id: number): Promise<UserDetail> {
    const user = isValidId(id)
      ? await this.prisma.user.findUnique({
          where: { id },
          select: USER_DETAIL,
        })
      : null;
    if (!user) {
      throw this.notFound();
    }
    return user;
  }

  async create(actor: AuthUser, dto: CreateUserDto): Promise<UserView> {
    this.assertManageable(actor, dto.role);
    const passwordHash = await this.passwords.hash(dto.password);
    return this.mapDuplicates(() =>
      this.prisma.user.create({
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          dni: dto.dni,
          username: dto.username,
          passwordHash,
          role: dto.role,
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
          select: { username: true, role: true, isActive: true },
        })
      : null;
    if (!target) {
      throw this.notFound();
    }
    this.assertCanUpdate(actor, id, target, dto);

    if (Object.values(dto).every((value) => value === undefined)) {
      return { user: await this.get(id) };
    }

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
    // Conditional on the role that was authorized: after a concurrent role
    // change the write matches no row instead of reaching a protected user.
    const { count } = await this.mapDuplicates(() =>
      this.prisma.user.updateMany({
        where: { id, role: target.role },
        data:
          id === actor.id
            ? profile
            : {
                ...profile,
                username: dto.username,
                role: dto.role,
                isActive: dto.isActive,
              },
      }),
    );
    if (count === 0) {
      throw new ConflictException(
        'El usuario fue modificado por otra persona. Actualice la lista e inténtelo nuevamente.',
      );
    }
    return { user: await this.get(id), passwordHash };
  }

  private assertCanUpdate(
    actor: AuthUser,
    id: number,
    target: Pick<User, 'username' | 'role' | 'isActive'>,
    dto: UpdateUserDto,
  ): void {
    if (id === actor.id) {
      // Keeps users, the single MASTER included, from locking themselves out.
      const changesLocked = SELF_LOCKED_FIELDS.some(
        (field) => dto[field] !== undefined && dto[field] !== target[field],
      );
      if (changesLocked) {
        throw new ForbiddenException(
          'No puede modificar su propio usuario, rol ni estado.',
        );
      }
      return;
    }
    this.assertManageable(actor, target.role);
    if (dto.role !== undefined) {
      this.assertManageable(actor, dto.role);
    }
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
  const words = [target].flat().join(' ').split(/[^A-Za-z0-9]+/);
  return (['username', 'dni'] as const).find((field) => words.includes(field));
}
