import { applyDecorators } from '@nestjs/common';
import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_ID } from '../../../common/ids';
import { PageQueryDto } from '../../../common/page-query.dto';
import { CatalogIsActive, CatalogName, IsActiveQuery } from './catalog-fields';

const SECTOR_MESSAGE = { message: 'El sector no es válido.' };

const SectorId = () =>
  applyDecorators(
    IsInt(SECTOR_MESSAGE),
    Min(1, SECTOR_MESSAGE),
    Max(MAX_ID, SECTOR_MESSAGE),
  );

export class CreateCategoryDto {
  @ApiProperty()
  @SectorId()
  sectorId!: number;

  @CatalogName()
  name!: string;

  @CatalogIsActive()
  isActive?: boolean;
}

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateCategoryDto extends PartialType(CreateCategoryDto, {
  skipNullProperties: false,
}) {}

/** The search matches the category name or the sector name. */
export class ListCategoriesDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @SectorId()
  sectorId?: number;

  @IsActiveQuery()
  isActive?: boolean;
}
