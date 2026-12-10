import { applyDecorators } from '@nestjs/common';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { PermissionLevel } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDefined, IsEnum, IsObject, ValidateNested } from 'class-validator';
import { PageQueryDto } from '../../../common/page-query.dto';
import type { PermissionMap } from '../../../common/permissions';
import {
  CatalogIsActive,
  CatalogName,
  IsActiveQuery,
} from '../../catalog/dto/catalog-fields';

const SectionLevel = (label: string) =>
  applyDecorators(
    ApiProperty({ enum: PermissionLevel }),
    IsEnum(PermissionLevel, {
      message: `El nivel de la sección ${label} debe ser Sin acceso, Solo lectura o Total.`,
    }),
  );

/**
 * Level of every section, each exactly once: the keys are the sections, so
 * a missing one fails its validator and an unknown one is rejected by the
 * whitelist.
 */
export class PermissionMatrixDto implements PermissionMap {
  @SectionLevel('Selector')
  SELECTOR!: PermissionLevel;

  @SectionLevel('Productos')
  PRODUCTS!: PermissionLevel;

  @SectionLevel('Sectores')
  SECTORS!: PermissionLevel;

  @SectionLevel('Categorías')
  CATEGORIES!: PermissionLevel;

  @SectionLevel('Atributos')
  ATTRIBUTES!: PermissionLevel;

  @SectionLevel('Etiquetas')
  TAGS!: PermissionLevel;

  @SectionLevel('Usuarios')
  USERS!: PermissionLevel;
}

export class CreatePermissionProfileDto {
  @CatalogName()
  name!: string;

  @CatalogIsActive()
  isActive?: boolean;

  @ApiProperty({ type: PermissionMatrixDto })
  @IsDefined({ message: 'Los permisos son obligatorios.' })
  @IsObject({ message: 'Los permisos deben indicar el nivel de cada sección.' })
  @ValidateNested()
  @Type(() => PermissionMatrixDto)
  permissions!: PermissionMatrixDto;
}

/**
 * Omitted fields are left unchanged; an explicit null is rejected. The
 * permissions, when sent, replace the whole matrix.
 */
export class UpdatePermissionProfileDto extends PartialType(
  CreatePermissionProfileDto,
  { skipNullProperties: false },
) {}

/** The search matches the profile name. */
export class ListPermissionProfilesDto extends PageQueryDto {
  @IsActiveQuery()
  isActive?: boolean;
}
