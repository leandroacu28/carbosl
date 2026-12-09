import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttributeValueType, Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { isValidId } from '../../common/ids';
import type { Page } from '../../common/page-query.dto';
import { escapeLike, searchTerms } from '../../common/search';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AUDIT_REFERENCES,
  AUDIT_USER,
  duplicateIndex,
  isDuplicate,
  isMissingRow,
} from './catalog-errors';
import type {
  AttributeOptionDto,
  CreateAttributeDto,
  ListAttributesDto,
  UpdateAttributeDto,
} from './dto/attribute.dto';

const ATTRIBUTE_VIEW = {
  id: true,
  name: true,
  unit: true,
  block: true,
  valueType: true,
  filterable: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  options: {
    select: { id: true, value: true, position: true, isActive: true },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  },
  ...AUDIT_REFERENCES,
} as const satisfies Prisma.AttributeSelect;

export type AttributeView = Prisma.AttributeGetPayload<{
  select: typeof ATTRIBUTE_VIEW;
}>;

/**
 * A single attribute: the row plus the names of its creator and last editor.
 * The list keeps the lighter references.
 */
const ATTRIBUTE_DETAIL_VIEW = {
  ...ATTRIBUTE_VIEW,
  creator: AUDIT_USER,
  updater: AUDIT_USER,
} as const satisfies Prisma.AttributeSelect;

export type AttributeDetailView = Prisma.AttributeGetPayload<{
  select: typeof ATTRIBUTE_DETAIL_VIEW;
}>;

type Transaction = Prisma.TransactionClient;

@Injectable()
export class AttributesService {
  constructor(private readonly prisma: PrismaService) {}

  async list({
    page,
    pageSize,
    search,
    block,
    valueType,
    isActive,
  }: ListAttributesDto): Promise<Page<AttributeView>> {
    const where: Prisma.AttributeWhereInput = {
      block,
      valueType,
      isActive,
      AND: searchTerms(search).map((term) => ({
        name: { contains: escapeLike(term) },
      })),
    };
    const [items, total] = await Promise.all([
      this.prisma.attribute.findMany({
        where,
        select: ATTRIBUTE_VIEW,
        // MySQL sorts enums by declaration, i.e. in the order of the sheet.
        orderBy: [{ block: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.attribute.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async get(id: number): Promise<AttributeDetailView> {
    const attribute = isValidId(id)
      ? await this.prisma.attribute.findUnique({
          where: { id },
          select: ATTRIBUTE_DETAIL_VIEW,
        })
      : null;
    if (!attribute) {
      throw notFound();
    }
    return attribute;
  }

  async create(actor: AuthUser, dto: CreateAttributeDto): Promise<AttributeView> {
    const options = dto.options ?? [];
    if (options.some((option) => option.id !== undefined)) {
      throw invalidOptions('Las opciones nuevas no tienen identificador.');
    }
    assertOptionsFit(dto.valueType, options);
    return mapErrors(() =>
      this.prisma.attribute.create({
        data: {
          name: dto.name,
          unit: dto.unit || null,
          block: dto.block,
          valueType: dto.valueType,
          filterable: dto.filterable ?? false,
          isActive: dto.isActive ?? true,
          creatorUserId: actor.id,
          options: {
            create: options.map((option, index) => ({
              value: option.value,
              position: index + 1,
              isActive: option.isActive ?? true,
            })),
          },
        },
        select: ATTRIBUTE_VIEW,
      }),
    );
  }

  async update(
    actor: AuthUser,
    id: number,
    dto: UpdateAttributeDto,
  ): Promise<AttributeDetailView> {
    const current = await this.get(id);
    if (Object.values(dto).every((value) => value === undefined)) {
      return current;
    }
    await mapErrors(() =>
      this.prisma.$transaction(async (tx) => {
        // Locks the row first, so concurrent edits of the options and type
        // are serialized. READ COMMITTED lets the reads after the lock see
        // what the previous edit committed.
        if (dto.valueType !== undefined) {
          await assertTypeChangeAllowed(tx, id, dto.valueType);
        }
        const { valueType } = await tx.attribute.update({
          where: { id },
          data: {
            name: dto.name,
            unit: dto.unit === undefined ? undefined : dto.unit || null,
            block: dto.block,
            valueType: dto.valueType,
            filterable: dto.filterable,
            isActive: dto.isActive,
            updaterUserId: actor.id,
          },
          select: { valueType: true },
        });
        const existing = await tx.attributeOption.findMany({
          where: { attributeId: id },
          select: { id: true, value: true, isActive: true },
        });
        if (dto.options === undefined) {
          assertOptionsFit(valueType, existing);
          return;
        }
        assertKeepsEveryOption(existing, dto.options);
        assertOptionsFit(valueType, dto.options);
        await writeOptions(tx, id, existing, dto.options);
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      }),
    );
    return this.get(id);
  }
}

/**
 * Technical sheets store values in the shape of the attribute type, so the
 * type cannot change once any sheet uses the attribute. Locks the row.
 */
async function assertTypeChangeAllowed(
  tx: Transaction,
  id: number,
  valueType: AttributeValueType,
): Promise<void> {
  const rows = await tx.$queryRaw<{ valueType: AttributeValueType }[]>`
    SELECT \`valueType\` FROM \`Attribute\` WHERE \`id\` = ${id} FOR UPDATE`;
  const current = rows[0]?.valueType;
  if (current === undefined || current === valueType) {
    return;
  }
  const used = await tx.sheetValue.count({ where: { attributeId: id } });
  if (used > 0) {
    throw new ConflictException({
      message:
        'No se puede cambiar el tipo de valor porque hay fichas técnicas que usan este atributo.',
      field: 'valueType',
    });
  }
}

/**
 * Options belong to OPTION attributes, which need at least one active option
 * to be usable. Since options are never deleted, an attribute that has some
 * cannot stop being an OPTION attribute.
 */
function assertOptionsFit(
  valueType: AttributeValueType,
  options: Pick<AttributeOptionDto, 'value' | 'isActive'>[],
): void {
  if (valueType !== AttributeValueType.OPTION) {
    if (options.length > 0) {
      throw new BadRequestException({
        message:
          'Solo los atributos de tipo lista de opciones pueden tener opciones. Un atributo que ya tiene opciones no puede cambiar de tipo.',
        field: 'valueType',
      });
    }
    return;
  }
  if (!options.some((option) => option.isActive !== false)) {
    throw invalidOptions('Agregue al menos una opción activa.');
  }
  const keys = options.map((option) => comparable(option.value));
  if (new Set(keys).size !== keys.length) {
    throw invalidOptions('Las opciones no pueden repetirse.');
  }
}

/**
 * The list must name every existing option once. Options are never deleted,
 * so an unknown id is a bad request. A missing one cannot be told apart from
 * an option that someone else added after the client loaded the attribute,
 * so it is reported as a conflict to refresh.
 */
function assertKeepsEveryOption(
  existing: { id: number }[],
  options: AttributeOptionDto[],
): void {
  const ids = options.flatMap((option) =>
    option.id === undefined ? [] : [option.id],
  );
  const known = new Set(existing.map((option) => option.id));
  if (new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
    throw invalidOptions('Las opciones enviadas no pertenecen al atributo.');
  }
  if (ids.length !== known.size) {
    throw new ConflictException({
      message:
        'Las opciones del atributo fueron modificadas por otra persona. Actualice la página e inténtelo nuevamente.',
      field: 'options',
    });
  }
}

async function writeOptions(
  tx: Transaction,
  attributeId: number,
  existing: { id: number; value: string }[],
  options: AttributeOptionDto[],
): Promise<void> {
  const previous = new Map(existing.map((option) => [option.id, option.value]));
  const renamed = options.filter(
    (option) =>
      option.id !== undefined && previous.get(option.id) !== option.value,
  );
  // Renamed options first take a value that cannot clash, so that two of
  // them may swap values without hitting the unique index.
  for (const option of renamed) {
    await tx.attributeOption.update({
      where: { id: option.id },
      data: { value: `\u0001${option.id}` },
    });
  }
  for (const [index, option] of options.entries()) {
    const data = {
      value: option.value,
      position: index + 1,
      isActive: option.isActive ?? true,
    };
    await (option.id === undefined
      ? tx.attributeOption.create({ data: { ...data, attributeId } })
      : tx.attributeOption.update({ where: { id: option.id }, data }));
  }
}

/** Matches the database collation, which ignores case and accents. */
function comparable(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');
}

async function mapErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isDuplicate(error)) {
      throw duplicateIndex(error).startsWith('AttributeOption')
        ? new ConflictException({
            message: 'Las opciones no pueden repetirse.',
            field: 'options',
          })
        : new ConflictException({
            message: 'Ya existe un atributo con ese nombre.',
            field: 'name',
          });
    }
    if (isMissingRow(error)) {
      throw notFound();
    }
    throw error;
  }
}

function invalidOptions(message: string): BadRequestException {
  return new BadRequestException({ message, field: 'options' });
}

function notFound(): NotFoundException {
  return new NotFoundException('El atributo no existe.');
}
