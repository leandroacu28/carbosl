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
import { PermissionSection } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, RequireSection } from '../../common/decorators';
import type { Page } from '../../common/page-query.dto';
import {
  CreateTagDimensionDto,
  CreateTagDto,
  CreateTagWithDimensionDto,
  ListTagDimensionsDto,
  ListTagsDto,
  ReorderTagDimensionsDto,
  ReorderTagsDto,
  UpdateTagDimensionDto,
  UpdateTagWithDimensionDto,
} from './dto/tag.dto';
import {
  TagsService,
  type TagDimensionView,
  type TagDetailView,
  type TagRowView,
} from './tags.service';

/**
 * Classification dimensions and their tags. Reading needs READ
 * in TAGS and editing FULL.
 */
@ApiTags('catalog')
@Controller('tag-dimensions')
export class TagDimensionsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  @RequireSection(PermissionSection.TAGS, 'READ')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListTagDimensionsDto): Promise<TagDimensionView[]> {
    return this.tags.list(query);
  }

  /** Takes every dimension in its new order. */
  @Put('order')
  @RequireSection(PermissionSection.TAGS, 'FULL')
  reorder(@Body() dto: ReorderTagDimensionsDto): Promise<TagDimensionView[]> {
    return this.tags.reorderDimensions(dto);
  }

  @Get(':id')
  @RequireSection(PermissionSection.TAGS, 'READ')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<TagDimensionView> {
    return this.tags.getDimension(id);
  }

  @Post()
  @RequireSection(PermissionSection.TAGS, 'FULL')
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateTagDimensionDto,
  ): Promise<TagDimensionView> {
    return this.tags.createDimension(actor, dto);
  }

  @Patch(':id')
  @RequireSection(PermissionSection.TAGS, 'FULL')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTagDimensionDto,
  ): Promise<TagDimensionView> {
    return this.tags.updateDimension(actor, id, dto);
  }

  /** Appends a tag to the dimension. Returns the dimension. */
  @Post(':id/tags')
  @RequireSection(PermissionSection.TAGS, 'FULL')
  createTag(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateTagDto,
  ): Promise<TagDimensionView> {
    return this.tags.createTag(actor, id, dto);
  }

  /** Takes every tag of the dimension in its new order. */
  @Put(':id/tags/order')
  @RequireSection(PermissionSection.TAGS, 'FULL')
  reorderTags(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReorderTagsDto,
  ): Promise<TagDimensionView> {
    return this.tags.reorderTags(id, dto);
  }
}

/** Tags as a flat list, each with its dimension. */
@ApiTags('catalog')
@Controller('tags')
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  @RequireSection(PermissionSection.TAGS, 'READ')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListTagsDto): Promise<Page<TagRowView>> {
    return this.tags.listTags(query);
  }

  @Get(':id')
  @RequireSection(PermissionSection.TAGS, 'READ')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<TagDetailView> {
    return this.tags.getTag(id);
  }

  /** Creates the tag; with dimensionName, also its new dimension. */
  @Post()
  @RequireSection(PermissionSection.TAGS, 'FULL')
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateTagWithDimensionDto,
  ): Promise<TagDetailView> {
    return this.tags.createTagWithDimension(actor, dto);
  }

  /** Edits the tag; dimensionId or dimensionName moves it. */
  @Patch(':id')
  @RequireSection(PermissionSection.TAGS, 'FULL')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTagWithDimensionDto,
  ): Promise<TagDetailView> {
    return this.tags.updateTagWithDimension(actor, id, dto);
  }
}
