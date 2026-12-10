import { applyDecorators } from '@nestjs/common';
import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/ids';
import { PageQueryDto } from '../../../common/page-query.dto';
import { Trim } from '../../../common/trim';
import { CatalogIsActive, CatalogName, IsActiveQuery } from './catalog-fields';
import { TagIdsQuery } from './tag.dto';

export const CODE_MAX_LENGTH = 20;
export const TEXT_MAX_LENGTH = 5000;
export const NUMBER_MAX_LENGTH = 50;
export const CONDITION_MAX_LENGTH = 100;
export const MAX_REVISION_NUMBER = 9999;
/** Matches the VARCHAR(1000) column of SheetRevision.detail. */
export const DETAIL_MAX_LENGTH = 1000;
export const DETAIL_REQUIRED_MESSAGE =
  'Indique el motivo de la nueva revisión.';
/** Sheets have a few dozen values; these only bound the request. */
export const MAX_VALUES = 500;
export const MAX_POINTS = 20;
/** Test temperatures in °C. */
export const MIN_TEMPERATURE = -273;
export const MAX_TEMPERATURE = 5000;

const id = (message: string) =>
  applyDecorators(
    IsInt({ message }),
    Min(1, { message }),
    Max(MAX_ID, { message }),
  );

/** Optional text that may be omitted or null. */
const NullableText = (field: string, max: number) =>
  applyDecorators(
    IsOptional(),
    Trim(),
    IsString({ message: `${field} debe ser un texto.` }),
    MaxLength(max, {
      message: `${field} no puede superar los ${max} caracteres.`,
    }),
  );

export class SeriesPointDto {
  @ApiPropertyOptional({ description: 'Test temperature in °C.' })
  @IsOptional()
  @IsInt({ message: 'La temperatura de ensayo debe ser un número entero.' })
  @Min(MIN_TEMPERATURE, { message: 'La temperatura de ensayo no es válida.' })
  @Max(MAX_TEMPERATURE, { message: 'La temperatura de ensayo no es válida.' })
  temperature?: number | null;

  @ApiProperty({ example: '> 70' })
  @Trim()
  @IsString({ message: 'El valor de la serie debe ser un texto.' })
  @IsNotEmpty({ message: 'Ingrese el valor de la serie.' })
  @MaxLength(NUMBER_MAX_LENGTH, {
    message: `El valor de la serie no puede superar los ${NUMBER_MAX_LENGTH} caracteres.`,
  })
  text!: string;
}

/**
 * Value of one attribute. Which fields apply depends on the attribute type:
 * text for TEXT and NUMBER (as printed, e.g. "> 99"), optionId for OPTION,
 * points for SERIES; condition for NUMBER and SERIES.
 */
export class SheetValueDto {
  @ApiProperty()
  @id('El atributo no es válido.')
  attributeId!: number;

  @ApiPropertyOptional()
  @NullableText('El valor', TEXT_MAX_LENGTH)
  text?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @id('La opción no es válida.')
  optionId?: number | null;

  @ApiPropertyOptional({ example: '5 hs, 1665 °C' })
  @NullableText('La condición de ensayo', CONDITION_MAX_LENGTH)
  condition?: string | null;

  @ApiPropertyOptional({ type: [SeriesPointDto] })
  @IsOptional()
  @IsArray({ message: 'La serie debe ser una lista de valores.' })
  @ArrayMaxSize(MAX_POINTS, {
    message: `La serie no puede tener más de ${MAX_POINTS} valores.`,
  })
  @ValidateNested({ each: true })
  @Type(() => SeriesPointDto)
  points?: SeriesPointDto[] | null;
}

const DATE_MESSAGE = 'La fecha debe tener el formato AAAA-MM-DD.';

export class SaveRevisionDto {
  @ApiProperty({ example: '2014-08-29' })
  @IsString({ message: DATE_MESSAGE })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: DATE_MESSAGE })
  date!: string;

  @ApiProperty({ type: [SheetValueDto] })
  @IsArray({ message: 'Los valores deben ser una lista.' })
  @ArrayMaxSize(MAX_VALUES, { message: 'La ficha tiene demasiados valores.' })
  @ValidateNested({ each: true })
  @Type(() => SheetValueDto)
  values!: SheetValueDto[];

  /**
   * Omitted: left unchanged. Empty or null: no detail, which the service
   * rejects when it would erase the detail of a revision that is not the
   * product's first one.
   */
  @ApiPropertyOptional({ maxLength: DETAIL_MAX_LENGTH })
  @NullableText('El detalle', DETAIL_MAX_LENGTH)
  detail?: string | null;
}

export class CreateRevisionDto extends SaveRevisionDto {
  @ApiProperty({ example: 5 })
  @IsInt({ message: 'El número de revisión debe ser un número entero.' })
  @Min(0, { message: 'El número de revisión no es válido.' })
  @Max(MAX_REVISION_NUMBER, { message: 'El número de revisión no es válido.' })
  number!: number;
}

/**
 * A new revision is created with its sheet values in one step (the client
 * edits a draft copied from the current one and sends it only on save) and
 * must say why it was created. The optional detail of the parent is omitted
 * so its IsOptional does not apply here.
 */
export class NewRevisionDto extends OmitType(CreateRevisionDto, ['detail']) {
  @ApiProperty({
    maxLength: DETAIL_MAX_LENGTH,
    example: 'Cambio de proveedor de materia prima.',
  })
  @Trim()
  @IsString({ message: DETAIL_REQUIRED_MESSAGE })
  @IsNotEmpty({ message: DETAIL_REQUIRED_MESSAGE })
  @MaxLength(DETAIL_MAX_LENGTH, {
    message: `El detalle no puede superar los ${DETAIL_MAX_LENGTH} caracteres.`,
  })
  detail!: string;
}

const CODE_MESSAGE = 'El código debe ser un texto.';

export class CreateProductDto {
  @CatalogName()
  name!: string;

  @ApiProperty({ maxLength: CODE_MAX_LENGTH, example: 'A023' })
  @Trim()
  @IsString({ message: CODE_MESSAGE })
  @IsNotEmpty({ message: 'El código es obligatorio.' })
  @MaxLength(CODE_MAX_LENGTH, {
    message: `El código no puede superar los ${CODE_MAX_LENGTH} caracteres.`,
  })
  code!: string;

  @ApiProperty()
  @id('La categoría no es válida.')
  categoryId!: number;

  @CatalogIsActive()
  isActive?: boolean;

  @ApiProperty({ type: CreateRevisionDto })
  @IsObject({ message: 'Complete la primera revisión de la ficha técnica.' })
  @ValidateNested()
  @Type(() => CreateRevisionDto)
  revision!: CreateRevisionDto;
}

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ['revision']),
  { skipNullProperties: false },
) {}

/** The search matches the product name or code. */
export class ListProductsDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @id('La categoría no es válida.')
  categoryId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @id('El sector no es válido.')
  sectorId?: number;

  @TagIdsQuery()
  tagIds?: number[];

  @IsActiveQuery()
  isActive?: boolean;
}
