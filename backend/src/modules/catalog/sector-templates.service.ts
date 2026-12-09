import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { isValidId } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { isDuplicate, isMissingReference, isMissingRow } from './catalog-errors';
import type {
  AddSectorAttributeDto,
  ReorderSectorAttributesDto,
  UpdateSectorAttributeDto,
} from './dto/sector-attribute.dto';

const ATTRIBUTE_SUMMARY = {
  id: true,
  name: true,
  unit: true,
  block: true,
  valueType: true,
  filterable: true,
  isActive: true,
} as const satisfies Prisma.AttributeSelect;

const TEMPLATE_ROW = {
  position: true,
  required: true,
  attribute: { select: ATTRIBUTE_SUMMARY },
} as const satisfies Prisma.SectorAttributeSelect;

export type TemplateRow = Prisma.SectorAttributeGetPayload<{
  select: typeof TEMPLATE_ROW;
}>;

export type AttributeSummary = Prisma.AttributeGetPayload<{
  select: typeof ATTRIBUTE_SUMMARY;
}>;

export interface SectorTemplate {
  sector: { id: number; name: string; isActive: boolean };
  /** In template order. */
  items: TemplateRow[];
}

type Transaction = Prisma.TransactionClient;

const LOCKED_WRITE = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
};

/**
 * Technical sheet template of a sector: its attributes, in order, and which
 * ones are required. Positions are kept contiguous from 1.
 */
@Injectable()
export class SectorTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(sectorId: number): Promise<SectorTemplate> {
    const sector = isValidId(sectorId)
      ? await this.prisma.sector.findUnique({
          where: { id: sectorId },
          select: {
            id: true,
            name: true,
            isActive: true,
            attributes: {
              select: TEMPLATE_ROW,
              orderBy: [{ position: 'asc' }, { id: 'asc' }],
            },
          },
        })
      : null;
    if (!sector) {
      throw sectorNotFound();
    }
    const { attributes: items, ...summary } = sector;
    return { sector: summary, items };
  }

  /** Active attributes that the template does not have yet. */
  async available(sectorId: number): Promise<AttributeSummary[]> {
    await this.get(sectorId);
    return this.prisma.attribute.findMany({
      where: { isActive: true, sectors: { none: { sectorId } } },
      select: ATTRIBUTE_SUMMARY,
      orderBy: [{ block: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }

  /** Appends the attribute at the end of the template. */
  async add(
    actor: AuthUser,
    sectorId: number,
    dto: AddSectorAttributeDto,
  ): Promise<SectorTemplate> {
    await this.write(actor, sectorId, async (tx) => {
      const attribute = await tx.attribute.findUnique({
        where: { id: dto.attributeId },
        select: { isActive: true },
      });
      if (!attribute) {
        throw invalidAttribute('El atributo seleccionado no existe.');
      }
      if (!attribute.isActive) {
        throw invalidAttribute('El atributo seleccionado está inactivo.');
      }
      const count = await tx.sectorAttribute.count({ where: { sectorId } });
      await tx.sectorAttribute.create({
        data: {
          sectorId,
          attributeId: dto.attributeId,
          position: count + 1,
          required: dto.required ?? false,
        },
      });
    });
    return this.get(sectorId);
  }

  async update(
    actor: AuthUser,
    sectorId: number,
    attributeId: number,
    dto: UpdateSectorAttributeDto,
  ): Promise<SectorTemplate> {
    if (!isValidId(attributeId)) {
      throw rowNotFound();
    }
    await this.write(actor, sectorId, async (tx) => {
      const { count } = await tx.sectorAttribute.updateMany({
        where: { sectorId, attributeId },
        data: { required: dto.required },
      });
      if (count === 0) {
        throw rowNotFound();
      }
    });
    return this.get(sectorId);
  }

  /** Removes the attribute and closes the gap it leaves. */
  async remove(
    actor: AuthUser,
    sectorId: number,
    attributeId: number,
  ): Promise<SectorTemplate> {
    await this.write(actor, sectorId, async (tx) => {
      const row = isValidId(attributeId)
        ? await tx.sectorAttribute.findUnique({
            where: { sectorId_attributeId: { sectorId, attributeId } },
            select: { id: true, position: true },
          })
        : null;
      if (!row) {
        throw rowNotFound();
      }
      await tx.sectorAttribute.delete({ where: { id: row.id } });
      await tx.sectorAttribute.updateMany({
        where: { sectorId, position: { gt: row.position } },
        data: { position: { decrement: 1 } },
      });
    });
    return this.get(sectorId);
  }

  /** Takes the whole template in its new order. */
  async reorder(
    actor: AuthUser,
    sectorId: number,
    dto: ReorderSectorAttributesDto,
  ): Promise<SectorTemplate> {
    await this.write(actor, sectorId, async (tx) => {
      const rows = await tx.sectorAttribute.findMany({
        where: { sectorId },
        select: { id: true, attributeId: true, position: true },
      });
      const byAttribute = new Map(rows.map((row) => [row.attributeId, row]));
      const ids = dto.attributeIds;
      if (
        ids.length !== rows.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !byAttribute.has(id))
      ) {
        throw new ConflictException({
          message:
            'La plantilla fue modificada por otra persona. Actualice la página e inténtelo nuevamente.',
          field: 'attributeIds',
        });
      }
      for (const [index, attributeId] of ids.entries()) {
        const row = byAttribute.get(attributeId)!;
        if (row.position !== index + 1) {
          await tx.sectorAttribute.update({
            where: { id: row.id },
            data: { position: index + 1 },
          });
        }
      }
    });
    return this.get(sectorId);
  }

  /**
   * Runs a template change in a transaction. It first records the change on
   * the sector, which also locks the sector row: concurrent changes of the
   * same template run one after the other, so positions stay contiguous.
   * READ COMMITTED makes the reads after the lock see the changes committed
   * while waiting; under REPEATABLE READ they would see the snapshot taken
   * by the read that Prisma runs before the update.
   */
  private async write(
    actor: AuthUser,
    sectorId: number,
    change: (tx: Transaction) => Promise<void>,
  ): Promise<void> {
    if (!isValidId(sectorId)) {
      throw sectorNotFound();
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.sector.update({
          where: { id: sectorId },
          data: { updaterUserId: actor.id },
          select: { id: true },
        });
        await change(tx);
      }, LOCKED_WRITE);
    } catch (error) {
      if (isDuplicate(error)) {
        throw new ConflictException({
          message: 'El atributo ya forma parte de la plantilla.',
          field: 'attributeId',
        });
      }
      if (isMissingReference(error)) {
        throw invalidAttribute('El atributo seleccionado no existe.');
      }
      if (isMissingRow(error)) {
        throw sectorNotFound();
      }
      throw error;
    }
  }
}

function invalidAttribute(message: string): BadRequestException {
  return new BadRequestException({ message, field: 'attributeId' });
}

function rowNotFound(): NotFoundException {
  return new NotFoundException('El atributo no forma parte de la plantilla.');
}

function sectorNotFound(): NotFoundException {
  return new NotFoundException('El sector no existe.');
}
