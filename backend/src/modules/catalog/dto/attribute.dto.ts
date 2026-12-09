import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { AttributeBlock, AttributeValueType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_ID } from '../../../common/ids';
import { PageQueryDto } from '../../../common/page-query.dto';
import { Trim } from '../../../common/trim';
import { CatalogIsActive, CatalogName, IsActiveQuery } from './catalog-fields';

export const UNIT_MAX_LENGTH = 30;
export const OPTION_MAX_LENGTH = 100;
export const MAX_OPTIONS = 100;

const BLOCK_MESSAGE = { message: 'El bloque no es válido.' };
const VALUE_TYPE_MESSAGE = { message: 'El tipo de valor no es válido.' };
const OPTION_ID_MESSAGE = { message: 'La opción no es válida.' };

export class AttributeOptionDto {
  /** Present for an existing option, absent for a new one. */
  @ApiPropertyOptional()
  @ValidateIf((_dto, value) => value !== undefined)
  @IsInt(OPTION_ID_MESSAGE)
  @Min(1, OPTION_ID_MESSAGE)
  @Max(MAX_ID, OPTION_ID_MESSAGE)
  id?: number;

  @ApiProperty({ maxLength: OPTION_MAX_LENGTH })
  @Trim()
  @IsString({ message: 'La opción debe ser un texto.' })
  @IsNotEmpty({ message: 'Las opciones no pueden estar vacías.' })
  @MaxLength(OPTION_MAX_LENGTH, {
    message: `Las opciones no pueden superar los ${OPTION_MAX_LENGTH} caracteres.`,
  })
  value!: string;

  @CatalogIsActive()
  isActive?: boolean;
}

export class CreateAttributeDto {
  @CatalogName()
  name!: string;

  /** An empty unit means the attribute has none. */
  @ApiPropertyOptional({ maxLength: UNIT_MAX_LENGTH })
  @Trim()
  @ValidateIf((_dto, value) => value !== undefined)
  @IsString({ message: 'La unidad debe ser un texto.' })
  @MaxLength(UNIT_MAX_LENGTH, {
    message: `La unidad no puede superar los ${UNIT_MAX_LENGTH} caracteres.`,
  })
  unit?: string;

  @ApiProperty({ enum: AttributeBlock })
  @IsEnum(AttributeBlock, BLOCK_MESSAGE)
  block!: AttributeBlock;

  @ApiProperty({ enum: AttributeValueType })
  @IsEnum(AttributeValueType, VALUE_TYPE_MESSAGE)
  valueType!: AttributeValueType;

  @ApiPropertyOptional({ default: false })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsBoolean({ message: 'El campo filtrable debe ser verdadero o falso.' })
  filterable?: boolean;

  @CatalogIsActive()
  isActive?: boolean;

  /**
   * Only for OPTION attributes, in display order. On update it is the whole
   * list: existing options keep their id, and none may be left out, since
   * options are deactivated rather than deleted.
   */
  @ApiPropertyOptional({ type: [AttributeOptionDto] })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray({ message: 'Las opciones deben ser una lista.' })
  @ArrayMaxSize(MAX_OPTIONS, {
    message: `Un atributo no puede tener más de ${MAX_OPTIONS} opciones.`,
  })
  @ValidateNested({ each: true })
  @Type(() => AttributeOptionDto)
  options?: AttributeOptionDto[];
}

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateAttributeDto extends PartialType(CreateAttributeDto, {
  skipNullProperties: false,
}) {}

/** The search matches the attribute name. */
export class ListAttributesDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: AttributeBlock })
  @IsOptional()
  @IsEnum(AttributeBlock, BLOCK_MESSAGE)
  block?: AttributeBlock;

  @ApiPropertyOptional({ enum: AttributeValueType })
  @IsOptional()
  @IsEnum(AttributeValueType, VALUE_TYPE_MESSAGE)
  valueType?: AttributeValueType;

  @IsActiveQuery()
  isActive?: boolean;
}
