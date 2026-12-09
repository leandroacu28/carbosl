import { PartialType } from '@nestjs/swagger';
import { PageQueryDto } from '../../../common/page-query.dto';
import { CatalogIsActive, CatalogName, IsActiveQuery } from './catalog-fields';

export class CreateSectorDto {
  @CatalogName()
  name!: string;

  @CatalogIsActive()
  isActive?: boolean;
}

/** Omitted fields are left unchanged; an explicit null is rejected. */
export class UpdateSectorDto extends PartialType(CreateSectorDto, {
  skipNullProperties: false,
}) {}

/** The search matches the sector name. */
export class ListSectorsDto extends PageQueryDto {
  @IsActiveQuery()
  isActive?: boolean;
}
