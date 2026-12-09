import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { MAX_ID } from '../../../common/ids';
import { PageQueryDto } from '../../../common/page-query.dto';
import { Trim } from '../../../common/trim';
import {
  CatalogIsActive,
  CatalogName,
  IsActiveQuery,
  NAME_MAX_LENGTH,
} from './catalog-fields';

/** Dimensions and their tags are a few dozen; these only bound the request. */
export const MAX_REORDER_ITEMS = 500;
export const MAX_PRODUCT_TAGS = 200;
/** Tags that a product list can be filtered by at once. */
export const MAX_FILTER_TAGS = 20;

const ids = (message: string, max: number) =>
  applyDecorators(
    IsArray({ message }),
    ArrayMaxSize(max, { message }),
    IsInt({ each: true, message }),
    Min(1, { each: true, message }),
    Max(MAX_ID, { each: true, message }),
  );

export class ListTagDimensionsDto {
  /** Also inactive dimensions and tags, for the screens that manage them. */
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'El filtro de inactivos debe ser true o false.' })
  includeInactive?: boolean;
}

const DIMENSION_MESSAGE = { message: 'La dimensión no es válida.' };

/** Optional dimension id; an explicit null is rejected. */
const DimensionId = () =>
  applyDecorators(
    ApiPropertyOptional(),
    ValidateIf((_dto, value) => value !== undefined),
    IsInt(DIMENSION_MESSAGE),
    Min(1, DIMENSION_MESSAGE),
    Max(MAX_ID, DIMENSION_MESSAGE),
  );

/** Name of a dimension to create along with the tag. */
const DimensionName = () =>
  applyDecorators(
    ApiPropertyOptional({ maxLength: NAME_MAX_LENGTH }),
    ValidateIf((_dto, value) => value !== undefined),
    Trim(),
    IsString({ message: 'El nombre de la dimensión debe ser un texto.' }),
    IsNotEmpty({ message: 'El nombre de la dimensión es obligatorio.' }),
    MaxLength(NAME_MAX_LENGTH, {
      message: `El nombre de la dimensión no puede superar los ${NAME_MAX_LENGTH} caracteres.`,
    }),
  );

/**
 * order: the selector order (dimension position, then tag position).
 * dimension: by dimension name, keeping each dimension's tags in order.
 */
export const TAG_SORTS = ['order', 'dimension'] as const;
export type TagSort = (typeof TAG_SORTS)[number];
export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

/** Flat list of tags; the search matches the tag or its dimension. */
export class ListTagsDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt(DIMENSION_MESSAGE)
  @Min(1, DIMENSION_MESSAGE)
  @Max(MAX_ID, DIMENSION_MESSAGE)
  dimensionId?: number;

  @IsActiveQuery()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: TAG_SORTS, default: 'order' })
  @IsOptional()
  @IsIn(TAG_SORTS, {
    message: 'El orden debe ser order o dimension.',
  })
  sortBy: TagSort = 'order';

  @ApiPropertyOptional({ enum: SORT_DIRECTIONS, default: 'asc' })
  @IsOptional()
  @IsIn(SORT_DIRECTIONS, {
    message: 'La dirección del orden debe ser asc o desc.',
  })
  sortDir: SortDirection = 'asc';
}

export class CreateTagDimensionDto {
  @CatalogName()
  name!: string;

  @CatalogIsActive()
  isActive?: boolean;
}

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateTagDimensionDto extends PartialType(CreateTagDimensionDto, {
  skipNullProperties: false,
}) {}

export class ReorderTagDimensionsDto {
  /** Every dimension, in the new order. */
  @ApiProperty({ type: [Number] })
  @ids('El orden de las dimensiones no es válido.', MAX_REORDER_ITEMS)
  dimensionIds!: number[];
}

export class CreateTagDto {
  @CatalogName()
  name!: string;

  @CatalogIsActive()
  isActive?: boolean;
}

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateTagDto extends PartialType(CreateTagDto, {
  skipNullProperties: false,
}) {}

/**
 * A tag with its dimension: either an existing one (dimensionId) or a new one
 * created in the same transaction (dimensionName). Exactly one is required;
 * the service checks that.
 */
export class CreateTagWithDimensionDto extends CreateTagDto {
  @DimensionId()
  dimensionId?: number;

  @DimensionName()
  dimensionName?: string;
}

/**
 * Omitted fields are left unchanged. dimensionId or dimensionName (at most
 * one) moves the tag to that dimension, created when it is new.
 */
export class UpdateTagWithDimensionDto extends UpdateTagDto {
  @DimensionId()
  dimensionId?: number;

  @DimensionName()
  dimensionName?: string;
}

export class ReorderTagsDto {
  /** Every tag of the dimension, in the new order. */
  @ApiProperty({ type: [Number] })
  @ids('El orden de las etiquetas no es válido.', MAX_REORDER_ITEMS)
  tagIds!: number[];
}

export class SetProductTagsDto {
  /** The complete set of tags of the product. */
  @ApiProperty({ type: [Number] })
  @ids('Las etiquetas no son válidas.', MAX_PRODUCT_TAGS)
  tagIds!: number[];
}

/**
 * Comma-separated tag ids for the product list (tagIds=3,7); an empty value
 * filters nothing. A repeated parameter arrives as an array and is rejected
 * like any other.
 */
export const TagIdsQuery = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: String,
      description: 'Comma-separated tag ids; products must have all of them.',
    }),
    IsOptional(),
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') {
        return value;
      }
      const list = value.trim();
      if (list === '') {
        return undefined;
      }
      return /^\d+(,\d+)*$/.test(list) ? list.split(',').map(Number) : value;
    }),
    ids('Las etiquetas del filtro no son válidas.', MAX_FILTER_TAGS),
  );
