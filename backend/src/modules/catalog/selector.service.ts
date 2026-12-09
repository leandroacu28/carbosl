import { BadRequestException, Injectable } from '@nestjs/common';
import { AttributeValueType, Prisma } from '@prisma/client';
import { escapeLike, searchTerms } from '../../common/search';
import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_SELECTOR_PAGE_SIZE,
  type SelectorSearchDto,
} from './dto/selector.dto';
import {
  countExcludedForMissingData,
  countOptions,
  countTags,
  matches,
  summarizeNumeric,
  type Candidate,
  type Criteria,
  type NumericBounds,
} from './selector-match';

const ACTIVE_SECTOR = { isActive: true } as const;

export interface SelectorValue {
  attributeId: number;
  /** As printed for NUMBER values; null for OPTION values. */
  text: string | null;
  option: { id: number; value: string } | null;
  qualifier: NumericBounds['qualifier'] | null;
  min: string | null;
  max: string | null;
}

export interface SelectorItem {
  id: number;
  name: string;
  code: string;
  sector: { id: number; name: string };
  category: { id: number; name: string };
  currentRevision: { number: number; date: string } | null;
  /** Values of the attributes being filtered, in filter order. */
  values: SelectorValue[];
  /** Active tags, by dimension and tag order. */
  tags: { id: number; name: string; dimensionId: number }[];
}

export interface TagFacet {
  dimension: { id: number; name: string };
  tags: { id: number; name: string; count: number; selected: boolean }[];
}

export interface OptionFacet {
  attribute: { id: number; name: string };
  options: { id: number; value: string; count: number; selected: boolean }[];
}

export interface NumericFacet {
  attribute: { id: number; name: string; unit: string | null };
  min: number | null;
  max: number | null;
  /** Products with a usable value. */
  count: number;
  /** Products whose value is missing or does not apply (--). */
  missing: number;
}

export interface SelectorResult {
  /** The requested page of the matching products, sorted by name. */
  items: SelectorItem[];
  /** Every matching product, not only this page. */
  total: number;
  page: number;
  pageSize: number;
  facets: {
    tags: TagFacet[];
    options: OptionFacet[];
    numeric: NumericFacet[];
  };
  /** Per numeric filter, products dropped only for lacking a value. */
  excludedForMissingData: { attributeId: number; count: number }[];
}

interface FacetAttribute {
  id: number;
  name: string;
  unit: string | null;
  valueType: AttributeValueType;
  options: { id: number; value: string }[];
}

/**
 * Faceted product selector. Candidates are the active products of active
 * categories and sectors, judged on their current revision. The search,
 * sector and category narrow the candidates; tags, options and numeric
 * filters are facets with disjunctive counts (see selector-match.ts).
 *
 * Matching and facet counts run in memory: the catalog has hundreds of
 * products, so every request, each page included, loads every candidate and
 * recomputes all matches and facets. If the catalog grows to thousands, move
 * the filtering and paging to SQL.
 */
@Injectable()
export class SelectorService {
  constructor(private readonly prisma: PrismaService) {}

  async search(dto: SelectorSearchDto): Promise<SelectorResult> {
    const sectorScope = await this.resolveSectorScope(dto);
    const [dimensions, facetAttributes] = await Promise.all([
      this.loadDimensions(),
      this.loadFacetAttributes(sectorScope),
    ]);
    const tagGroups = groupTags(dto.tagIds ?? [], dimensions);
    checkFilters(dto, facetAttributes);
    const numeric = (dto.numeric ?? []).map((filter) => ({
      attributeId: filter.attributeId,
      min: filter.min ?? undefined,
      max: filter.max ?? undefined,
    }));
    const optionGroups = new Map(
      (dto.options ?? []).map((filter) => [
        filter.attributeId,
        new Set(filter.optionIds),
      ]),
    );
    const criteria: Criteria = {
      tags: tagGroups,
      numeric,
      options: optionGroups,
    };

    // Filters only use facet attributes, so these cover them too.
    const rows = await this.loadCandidates(
      dto,
      facetAttributes.map((attribute) => attribute.id),
    );
    const candidates = rows.map(toCandidate);
    const matching = rows.filter((_row, index) =>
      matches(candidates[index]!, criteria),
    );

    const displayed = [
      ...numeric.map((filter) => filter.attributeId),
      ...optionGroups.keys(),
    ];
    const tagNames = new Map(
      dimensions.flatMap((dimension) =>
        dimension.tags.map((tag) => [tag.id, { ...tag, dimensionId: dimension.id }]),
      ),
    );
    const tagOrder = new Map([...tagNames.keys()].map((id, index) => [id, index]));

    // Facets are counted over every match; only the items are paged. A page
    // past the end is answered empty with the real total, not clamped, so
    // the client can tell and move to the last page.
    const page = dto.page ?? 1;
    const pageSize = dto.pageSize ?? DEFAULT_SELECTOR_PAGE_SIZE;
    const start = (page - 1) * pageSize;

    return {
      items: matching
        .slice(start, start + pageSize)
        .map((row) => toItem(row, displayed, tagNames, tagOrder)),
      total: matching.length,
      page,
      pageSize,
      facets: {
        tags: dimensions.map((dimension) => {
          const selected = tagGroups.get(dimension.id) ?? new Set<number>();
          const counts = countTags(
            candidates,
            criteria,
            dimension.id,
            dimension.tags.map((tag) => tag.id),
          );
          return {
            dimension: { id: dimension.id, name: dimension.name },
            tags: dimension.tags.map((tag) => ({
              ...tag,
              count: counts.get(tag.id) ?? 0,
              selected: selected.has(tag.id),
            })),
          };
        }),
        options: facetAttributes
          .filter((attribute) => attribute.valueType === AttributeValueType.OPTION)
          .map((attribute) => {
            const selected = optionGroups.get(attribute.id) ?? new Set<number>();
            const counts = countOptions(
              candidates,
              criteria,
              attribute.id,
              attribute.options.map((option) => option.id),
            );
            return {
              attribute: { id: attribute.id, name: attribute.name },
              options: attribute.options.map((option) => ({
                ...option,
                count: counts.get(option.id) ?? 0,
                selected: selected.has(option.id),
              })),
            };
          }),
        numeric: facetAttributes
          .filter((attribute) => attribute.valueType === AttributeValueType.NUMBER)
          .map((attribute) => ({
            attribute: {
              id: attribute.id,
              name: attribute.name,
              unit: attribute.unit,
            },
            ...summarizeNumeric(candidates, criteria, attribute.id),
          })),
      },
      excludedForMissingData: numeric.map(({ attributeId }) => ({
        attributeId,
        count: countExcludedForMissingData(candidates, criteria, attributeId),
      })),
    };
  }

  /** Active dimensions with their active tags, in display order. */
  private loadDimensions() {
    return this.prisma.tagDimension.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        tags: {
          where: { isActive: true },
          select: { id: true, name: true },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Sectors whose templates give the facets: the selected sectors, the
   * sectors of the selected categories, or both intersected; null for every
   * active sector. Unknown or inactive selections are reported, not ignored.
   */
  private async resolveSectorScope(
    dto: SelectorSearchDto,
  ): Promise<number[] | null> {
    const sectorIds = unique(dto.sectorIds);
    const categoryIds = unique(dto.categoryIds);
    const [sectors, categories] = await Promise.all([
      sectorIds.length === 0
        ? null
        : this.prisma.sector.findMany({
            where: { id: { in: sectorIds }, isActive: true },
            select: { id: true },
          }),
      categoryIds.length === 0
        ? null
        : this.prisma.category.findMany({
            where: {
              id: { in: categoryIds },
              isActive: true,
              sector: ACTIVE_SECTOR,
            },
            select: { id: true, sectorId: true },
          }),
    ]);
    if (sectors && sectors.length !== sectorIds.length) {
      throw new BadRequestException({
        message:
          'Algún sector del filtro no existe o está inactivo. Recargue la página.',
        field: 'sectorIds',
      });
    }
    if (categories && categories.length !== categoryIds.length) {
      throw new BadRequestException({
        message:
          'Alguna categoría del filtro no existe o está inactiva. Recargue la página.',
        field: 'categoryIds',
      });
    }
    if (!categories) {
      return sectors ? sectorIds : null;
    }
    const categorySectors = unique(categories.map((row) => row.sectorId));
    return sectors
      ? categorySectors.filter((id) => sectorIds.includes(id))
      : categorySectors;
  }

  /**
   * Active, filterable NUMBER and OPTION attributes that the template of an
   * active sector in scope uses, with their active options.
   */
  private async loadFacetAttributes(
    sectorScope: number[] | null,
  ): Promise<FacetAttribute[]> {
    return this.prisma.attribute.findMany({
      where: {
        isActive: true,
        filterable: true,
        valueType: {
          in: [AttributeValueType.NUMBER, AttributeValueType.OPTION],
        },
        sectors: {
          some: {
            sector:
              sectorScope === null
                ? ACTIVE_SECTOR
                : { ...ACTIVE_SECTOR, id: { in: sectorScope } },
          },
        },
      },
      select: {
        id: true,
        name: true,
        unit: true,
        valueType: true,
        options: {
          where: { isActive: true },
          select: { id: true, value: true },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }


  private loadCandidates(dto: SelectorSearchDto, attributeIds: number[]) {
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      categoryId: dto.categoryIds?.length
        ? { in: dto.categoryIds }
        : undefined,
      category: {
        isActive: true,
        sectorId: dto.sectorIds?.length ? { in: dto.sectorIds } : undefined,
        sector: ACTIVE_SECTOR,
      },
      // Every word must match the name or the code.
      AND: searchTerms(dto.search).map((term): Prisma.ProductWhereInput => {
        const contains = escapeLike(term);
        return { OR: [{ name: { contains } }, { code: { contains } }] };
      }),
    };
    return this.prisma.product.findMany({
      where,
      select: {
        id: true,
        name: true,
        code: true,
        category: {
          select: {
            id: true,
            name: true,
            sector: { select: { id: true, name: true } },
          },
        },
        revisions: {
          select: {
            number: true,
            date: true,
            values: {
              where: { attributeId: { in: attributeIds } },
              select: {
                attributeId: true,
                text: true,
                qualifier: true,
                minValue: true,
                maxValue: true,
                option: { select: { id: true, value: true } },
              },
            },
          },
          orderBy: { number: 'desc' },
          take: 1,
        },
        tags: { select: { tagId: true } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }
}

/**
 * Checks the numeric and option filters against the facet attributes, so a
 * filter is accepted only where its facet is offered. Each attribute must be
 * of the right type and filtered once; a numeric filter needs a bound and
 * its bounds must not be reversed; options must be active options of their
 * attribute.
 */
function checkFilters(
  dto: SelectorSearchDto,
  facetAttributes: FacetAttribute[],
): void {
  const attributes = new Map(facetAttributes.map((row) => [row.id, row]));
  const seen = new Set<number>();
  const check = (
    attributeId: number,
    type: AttributeValueType,
    field: string,
  ): FacetAttribute => {
    const attribute = attributes.get(attributeId);
    if (attribute === undefined) {
      throw new BadRequestException({
        message:
          'El atributo del filtro no existe, no admite filtros o no está en la plantilla de los sectores elegidos.',
        field,
      });
    }
    if (attribute.valueType !== type) {
      throw new BadRequestException({
        message:
          type === AttributeValueType.NUMBER
            ? `El atributo ${attribute.name} no admite filtros numéricos.`
            : `El atributo ${attribute.name} no admite filtros por opción.`,
        field,
      });
    }
    if (seen.has(attributeId)) {
      throw new BadRequestException({
        message: `El atributo ${attribute.name} está filtrado más de una vez.`,
        field,
      });
    }
    seen.add(attributeId);
    return attribute;
  };
  (dto.numeric ?? []).forEach((filter, index) => {
    check(
      filter.attributeId,
      AttributeValueType.NUMBER,
      `numeric.${index}.attributeId`,
    );
    if (filter.min == null && filter.max == null) {
      throw new BadRequestException({
        message: 'Indique un mínimo, un máximo o ambos.',
        field: `numeric.${index}`,
      });
    }
    if (filter.min != null && filter.max != null && filter.min > filter.max) {
      throw new BadRequestException({
        message: 'El mínimo del filtro no puede superar al máximo.',
        field: `numeric.${index}.min`,
      });
    }
  });
  (dto.options ?? []).forEach((filter, index) => {
    const attribute = check(
      filter.attributeId,
      AttributeValueType.OPTION,
      `options.${index}.attributeId`,
    );
    const valid = new Set(attribute.options.map((option) => option.id));
    if (filter.optionIds.some((id) => !valid.has(id))) {
      throw new BadRequestException({
        message: `Las opciones del filtro de ${attribute.name} no son válidas.`,
        field: `options.${index}.optionIds`,
      });
    }
  });
}

function unique(ids: number[] | undefined): number[] {
  return [...new Set(ids ?? [])];
}

type CandidateRow = Awaited<
  ReturnType<SelectorService['loadCandidates']>
>[number];

/**
 * Groups the selected tags by dimension. Every tag must be active and belong
 * to an active dimension, so a stale selection is reported, not ignored.
 */
function groupTags(
  tagIds: number[],
  dimensions: { id: number; tags: { id: number }[] }[],
): Map<number, Set<number>> {
  const dimensionOf = new Map(
    dimensions.flatMap((dimension) =>
      dimension.tags.map((tag) => [tag.id, dimension.id] as const),
    ),
  );
  const groups = new Map<number, Set<number>>();
  for (const tagId of tagIds) {
    const dimensionId = dimensionOf.get(tagId);
    if (dimensionId === undefined) {
      throw new BadRequestException({
        message:
          'Alguna etiqueta del filtro no existe o está inactiva. Recargue la página.',
        field: 'tagIds',
      });
    }
    const group = groups.get(dimensionId) ?? new Set<number>();
    group.add(tagId);
    groups.set(dimensionId, group);
  }
  return groups;
}

function toCandidate(row: CandidateRow): Candidate {
  const numbers = new Map<number, NumericBounds>();
  const options = new Map<number, number>();
  for (const value of row.revisions[0]?.values ?? []) {
    if (value.option) {
      options.set(value.attributeId, value.option.id);
    } else if (value.qualifier) {
      numbers.set(value.attributeId, {
        qualifier: value.qualifier,
        min: toNumber(value.minValue),
        max: toNumber(value.maxValue),
      });
    }
  }
  return {
    id: row.id,
    tagIds: new Set(row.tags.map((tag) => tag.tagId)),
    numbers,
    options,
  };
}

/** DECIMAL(14,4) has at most 14 significant digits, exact in a double. */
function toNumber(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value.toString());
}

function toItem(
  { category, revisions, tags, ...product }: CandidateRow,
  displayed: number[],
  tagNames: Map<number, { id: number; name: string; dimensionId: number }>,
  tagOrder: Map<number, number>,
): SelectorItem {
  const current = revisions[0];
  const values = new Map(
    (current?.values ?? []).map((value) => [value.attributeId, value]),
  );
  return {
    ...product,
    sector: category.sector,
    category: { id: category.id, name: category.name },
    currentRevision: current
      ? { number: current.number, date: current.date.toISOString().slice(0, 10) }
      : null,
    values: displayed.flatMap((attributeId) => {
      const value = values.get(attributeId);
      return value
        ? [
            {
              attributeId,
              text: value.option ? null : value.text,
              option: value.option,
              qualifier: value.qualifier,
              min: value.minValue?.toString() ?? null,
              max: value.maxValue?.toString() ?? null,
            },
          ]
        : [];
    }),
    tags: tags
      .flatMap(({ tagId }) => {
        const tag = tagNames.get(tagId);
        return tag ? [tag] : [];
      })
      .sort((a, b) => tagOrder.get(a.id)! - tagOrder.get(b.id)!),
  };
}
