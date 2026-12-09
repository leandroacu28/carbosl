import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Trim } from '../../../common/trim';

export const NAME_MAX_LENGTH = 100;

export const CatalogName = () =>
  applyDecorators(
    ApiProperty({ maxLength: NAME_MAX_LENGTH }),
    Trim(),
    IsString({ message: 'El nombre debe ser un texto.' }),
    IsNotEmpty({ message: 'El nombre es obligatorio.' }),
    MaxLength(NAME_MAX_LENGTH, {
      message: `El nombre no puede superar los ${NAME_MAX_LENGTH} caracteres.`,
    }),
  );

/**
 * Optional, but an explicit null is rejected. Not @IsOptional() for that
 * reason, and without an initializer so update DTOs do not inherit it.
 */
export const CatalogIsActive = () =>
  applyDecorators(
    ApiPropertyOptional({ default: true }),
    ValidateIf((_dto, value) => value !== undefined),
    IsBoolean({ message: 'El estado debe ser verdadero o falso.' }),
  );

/**
 * Status filter of a list query (isActive=true|false). Omitted lists every
 * row, so callers that do not send it keep seeing inactive ones too.
 */
export const IsActiveQuery = () =>
  applyDecorators(
    ApiPropertyOptional(),
    IsOptional(),
    Transform(({ value }: { value: unknown }) =>
      value === 'true' ? true : value === 'false' ? false : value,
    ),
    IsBoolean({ message: 'El filtro de estado debe ser true o false.' }),
  );
