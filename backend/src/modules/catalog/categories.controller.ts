import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionSection } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, RequireSection } from '../../common/decorators';
import type { Page } from '../../common/page-query.dto';
import {
  CategoriesService,
  type CategoryDetailView,
  type CategoryView,
} from './categories.service';
import {
  CreateCategoryDto,
  ListCategoriesDto,
  UpdateCategoryDto,
} from './dto/category.dto';

/** Reading needs READ in the section and editing FULL; see RequireSection. */
@ApiTags('catalog')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequireSection(PermissionSection.CATEGORIES, 'READ')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListCategoriesDto): Promise<Page<CategoryView>> {
    return this.categories.list(query);
  }

  @Get(':id')
  @RequireSection(PermissionSection.CATEGORIES, 'READ')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<CategoryDetailView> {
    return this.categories.get(id);
  }

  @Post()
  @RequireSection(PermissionSection.CATEGORIES, 'FULL')
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateCategoryDto,
  ): Promise<CategoryView> {
    return this.categories.create(actor, dto);
  }

  @Patch(':id')
  @RequireSection(PermissionSection.CATEGORIES, 'FULL')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryDetailView> {
    return this.categories.update(actor, id, dto);
  }
}
