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
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Roles } from '../../common/decorators';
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

/** Every signed-in user can read the catalog; MASTER and ADMIN edit it. */
@ApiTags('catalog')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListCategoriesDto): Promise<Page<CategoryView>> {
    return this.categories.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<CategoryDetailView> {
    return this.categories.get(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateCategoryDto,
  ): Promise<CategoryView> {
    return this.categories.create(actor, dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryDetailView> {
    return this.categories.update(actor, id, dto);
  }
}
