import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Roles } from '../../common/decorators';
import type { Page } from '../../common/page-query.dto';
import {
  CreateProductDto,
  ListProductsDto,
  NewRevisionDto,
  SaveRevisionDto,
  UpdateProductDto,
} from './dto/product.dto';
import { SetProductTagsDto } from './dto/tag.dto';
import {
  ProductsService,
  type ProductSummary,
  type ProductView,
  type RevisionSummary,
  type RevisionView,
} from './products.service';

/**
 * Products and the revisions of their technical sheets. Every signed-in user
 * can read them; MASTER and ADMIN edit them. Only the current (highest)
 * revision can be edited; earlier ones are kept as history.
 */
@ApiTags('catalog')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListProductsDto): Promise<Page<ProductSummary>> {
    return this.products.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<ProductView> {
    return this.products.get(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateProductDto,
  ): Promise<ProductView> {
    return this.products.create(actor, dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductView> {
    return this.products.update(actor, id, dto);
  }

  /** Replaces the classification tags of the product. */
  @Put(':id/tags')
  @Roles(Role.ADMIN)
  setTags(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetProductTagsDto,
  ): Promise<ProductView> {
    return this.products.setTags(actor, id, dto);
  }

  @Get(':id/revisions')
  @Header('Cache-Control', 'no-store')
  listRevisions(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<RevisionSummary[]> {
    return this.products.listRevisions(id);
  }

  @Get(':id/revisions/:number')
  @Header('Cache-Control', 'no-store')
  getRevision(
    @Param('id', ParseIntPipe) id: number,
    @Param('number', ParseIntPipe) number: number,
  ): Promise<RevisionView> {
    return this.products.getRevision(id, number);
  }

  /** Starts a revision as a copy of the current one. */
  @Post(':id/revisions')
  @Roles(Role.ADMIN)
  createRevision(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: NewRevisionDto,
  ): Promise<RevisionView> {
    return this.products.createRevision(actor, id, dto);
  }

  /** Replaces the date and values of the current revision. */
  @Put(':id/revisions/:number')
  @Roles(Role.ADMIN)
  saveRevision(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('number', ParseIntPipe) number: number,
    @Body() dto: SaveRevisionDto,
  ): Promise<RevisionView> {
    return this.products.saveRevision(actor, id, number, dto);
  }
}
