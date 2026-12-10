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
  type AttributeDetailView,
  AttributesService,
  type AttributeView,
} from './attributes.service';
import {
  CreateAttributeDto,
  ListAttributesDto,
  UpdateAttributeDto,
} from './dto/attribute.dto';

/** Reading needs READ in the section and editing FULL; see RequireSection. */
@ApiTags('catalog')
@Controller('attributes')
export class AttributesController {
  constructor(private readonly attributes: AttributesService) {}

  @Get()
  @RequireSection(PermissionSection.ATTRIBUTES, 'READ')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListAttributesDto): Promise<Page<AttributeView>> {
    return this.attributes.list(query);
  }

  @Get(':id')
  @RequireSection(PermissionSection.ATTRIBUTES, 'READ')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<AttributeDetailView> {
    return this.attributes.get(id);
  }

  @Post()
  @RequireSection(PermissionSection.ATTRIBUTES, 'FULL')
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateAttributeDto,
  ): Promise<AttributeView> {
    return this.attributes.create(actor, dto);
  }

  @Patch(':id')
  @RequireSection(PermissionSection.ATTRIBUTES, 'FULL')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAttributeDto,
  ): Promise<AttributeDetailView> {
    return this.attributes.update(actor, id, dto);
  }
}
