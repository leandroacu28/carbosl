import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/ids';
import { Trim } from '../../../common/trim';

export const SELECTOR_SEARCH_MAX_LENGTH = 100;
/** Bounds the request; the interview uses a handful of each. */
export const MAX_SELECTOR_IDS = 50;
export const MAX_SELECTOR_FILTERS = 30;
/** Matches the DECIMAL(14,4) columns of the sheet values. */
export const MAX_FILTER_MAGNITUDE = 9_999_999_999;
/** Page sizes offered by the selector; the first is the default. */
export const SELECTOR_PAGE_SIZES = [20, 50, 100] as const;
export const DEFAULT_SELECTOR_PAGE_SIZE = SELECTOR_PAGE_SIZES[0];
/** Same ceiling as the list endpoints (PageQueryDto). */
export const MAX_SELECTOR_PAGE = 1_000_000;

const PAGE_MESSAGE = { message: 'La página no es válida.' };
const PAGE_SIZE_MESSAGE = {
  message: 'El tamaño de página debe ser 20, 50 o 100.',
};

const ids = (message: string) =>
  applyDecorators(
    IsOptional(),
    IsArray({ message }),
    ArrayMaxSize(MAX_SELECTOR_IDS, { message }),
    IsInt({ each: true, message }),
    Min(1, { each: true, message }),
    Max(MAX_ID, { each: true, message }),
  );

const id = (message: string) =>
  applyDecorators(
    IsInt({ message }),
    Min(1, { message }),
    Max(MAX_ID, { message }),
  );

const BOUND_MESSAGE = 'El límite del filtro debe ser un número.';

const bound = () =>
  applyDecorators(
    ApiPropertyOptional(),
    IsOptional(),
    IsNumber(
      { allowNaN: false, allowInfinity: false },
      { message: BOUND_MESSAGE },
    ),
    Min(-MAX_FILTER_MAGNITUDE, { message: 'El límite del filtro no es válido.' }),
    Max(MAX_FILTER_MAGNITUDE, { message: 'El límite del filtro no es válido.' }),
  );

/**
 * Products whose value can fall within [min, max]; both inclusive. An omitted
 * or null bound leaves that side open.
 */
export class NumericFilterDto {
  @ApiProperty()
  @id('El atributo del filtro no es válido.')
  attributeId!: number;

  @bound()
  min?: number | null;

  @bound()
  max?: number | null;
}

/** Products that chose any of the options. */
export class OptionFilterDto {
  @ApiProperty()
  @id('El atributo del filtro no es válido.')
  attributeId!: number;

  @ApiProperty({ type: [Number] })
  @IsArray({ message: 'Las opciones del filtro no son válidas.' })
  @ArrayNotEmpty({ message: 'Elija al menos una opción del filtro.' })
  @ArrayMaxSize(MAX_SELECTOR_IDS, {
    message: 'Las opciones del filtro no son válidas.',
  })
  @IsInt({ each: true, message: 'Las opciones del filtro no son válidas.' })
  @Min(1, { each: true, message: 'Las opciones del filtro no son válidas.' })
  @Max(MAX_ID, { each: true, message: 'Las opciones del filtro no son válidas.' })
  optionIds!: number[];
}

/**
 * Interview data of the advisor. Every field is optional; an empty body
 * lists every active product with its facets.
 */
export class SelectorSearchDto {
  /** Every word must match the product name or code. */
  @ApiPropertyOptional({ maxLength: SELECTOR_SEARCH_MAX_LENGTH })
  @IsOptional()
  @Trim()
  @IsString({ message: 'La búsqueda debe ser un texto.' })
  @MaxLength(SELECTOR_SEARCH_MAX_LENGTH, {
    message: `La búsqueda no puede superar los ${SELECTOR_SEARCH_MAX_LENGTH} caracteres.`,
  })
  search?: string;

  @ApiPropertyOptional({ type: [Number] })
  @ids('Los sectores del filtro no son válidos.')
  sectorIds?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @ids('Las categorías del filtro no son válidas.')
  categoryIds?: number[];

  /** Any tag of a dimension, and every dimension with a selection. */
  @ApiPropertyOptional({ type: [Number] })
  @ids('Las etiquetas del filtro no son válidas.')
  tagIds?: number[];

  @ApiPropertyOptional({ type: [NumericFilterDto] })
  @IsOptional()
  @IsArray({ message: 'Los filtros numéricos no son válidos.' })
  @ArrayMaxSize(MAX_SELECTOR_FILTERS, {
    message: 'Hay demasiados filtros numéricos.',
  })
  @ValidateNested({ each: true })
  @Type(() => NumericFilterDto)
  numeric?: NumericFilterDto[];

  @ApiPropertyOptional({ type: [OptionFilterDto] })
  @IsOptional()
  @IsArray({ message: 'Los filtros de opciones no son válidos.' })
  @ArrayMaxSize(MAX_SELECTOR_FILTERS, {
    message: 'Hay demasiados filtros de opciones.',
  })
  @ValidateNested({ each: true })
  @Type(() => OptionFilterDto)
  options?: OptionFilterDto[];

  /** 1 when omitted. A page past the end has no items but the real total. */
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @IsInt(PAGE_MESSAGE)
  @Min(1, PAGE_MESSAGE)
  @Max(MAX_SELECTOR_PAGE, PAGE_MESSAGE)
  page?: number;

  /** 20 when omitted. */
  @ApiPropertyOptional({
    enum: SELECTOR_PAGE_SIZES,
    default: DEFAULT_SELECTOR_PAGE_SIZE,
  })
  @IsOptional()
  @IsIn(SELECTOR_PAGE_SIZES, PAGE_SIZE_MESSAGE)
  pageSize?: number;
}
