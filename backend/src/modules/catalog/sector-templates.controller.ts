import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionSection } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, RequireSection } from '../../common/decorators';
import {
  AddSectorAttributeDto,
  ReorderSectorAttributesDto,
  UpdateSectorAttributeDto,
} from './dto/sector-attribute.dto';
import {
  type AttributeSummary,
  type SectorTemplate,
  SectorTemplatesService,
} from './sector-templates.service';

/**
 * Technical sheet template of a sector. Part of SECTORS: reading
 * needs READ and editing FULL. Changes answer with the whole template.
 */
@ApiTags('catalog')
@Controller('sectors/:sectorId/attributes')
export class SectorTemplatesController {
  constructor(private readonly templates: SectorTemplatesService) {}

  @Get()
  @RequireSection(PermissionSection.SECTORS, 'READ')
  @Header('Cache-Control', 'no-store')
  get(
    @Param('sectorId', ParseIntPipe) sectorId: number,
  ): Promise<SectorTemplate> {
    return this.templates.get(sectorId);
  }

  @Get('available')
  @RequireSection(PermissionSection.SECTORS, 'READ')
  @Header('Cache-Control', 'no-store')
  available(
    @Param('sectorId', ParseIntPipe) sectorId: number,
  ): Promise<AttributeSummary[]> {
    return this.templates.available(sectorId);
  }

  @Post()
  @RequireSection(PermissionSection.SECTORS, 'FULL')
  add(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Body() dto: AddSectorAttributeDto,
  ): Promise<SectorTemplate> {
    return this.templates.add(actor, sectorId, dto);
  }

  @Put('order')
  @RequireSection(PermissionSection.SECTORS, 'FULL')
  reorder(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Body() dto: ReorderSectorAttributesDto,
  ): Promise<SectorTemplate> {
    return this.templates.reorder(actor, sectorId, dto);
  }

  @Patch(':attributeId')
  @RequireSection(PermissionSection.SECTORS, 'FULL')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Param('attributeId', ParseIntPipe) attributeId: number,
    @Body() dto: UpdateSectorAttributeDto,
  ): Promise<SectorTemplate> {
    return this.templates.update(actor, sectorId, attributeId, dto);
  }

  @Delete(':attributeId')
  @RequireSection(PermissionSection.SECTORS, 'FULL')
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Param('attributeId', ParseIntPipe) attributeId: number,
  ): Promise<SectorTemplate> {
    return this.templates.remove(actor, sectorId, attributeId);
  }
}
