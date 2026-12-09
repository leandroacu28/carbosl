import { Module } from '@nestjs/common';
import { AttributesController } from './attributes.controller';
import { AttributesService } from './attributes.service';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { SectorTemplatesController } from './sector-templates.controller';
import { SectorTemplatesService } from './sector-templates.service';
import { SectorsController } from './sectors.controller';
import { SectorsService } from './sectors.service';
import { SelectorController } from './selector.controller';
import { SelectorService } from './selector.service';
import { TagDimensionsController, TagsController } from './tags.controller';
import { TagsService } from './tags.service';

@Module({
  controllers: [
    SectorsController,
    CategoriesController,
    AttributesController,
    SectorTemplatesController,
    ProductsController,
    TagDimensionsController,
    TagsController,
    SelectorController,
  ],
  providers: [
    SectorsService,
    CategoriesService,
    AttributesService,
    SectorTemplatesService,
    ProductsService,
    TagsService,
    SelectorService,
  ],
})
export class CatalogModule {}
