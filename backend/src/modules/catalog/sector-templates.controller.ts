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
import { Role } from '@prisma/client';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Roles } from '../../common/decorators';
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
 * Technical sheet template of a sector. Every signed-in user can read it;
 * MASTER and ADMIN edit it. Changes answer with the whole template.
 */
@ApiTags('catalog')
@Controller('sectors/:sectorId/attributes')
export class SectorTemplatesController {
  constructor(private readonly templates: SectorTemplatesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(
    @Param('sectorId', ParseIntPipe) sectorId: number,
  ): Promise<SectorTemplate> {
    return this.templates.get(sectorId);
  }

  @Get('available')
  @Header('Cache-Control', 'no-store')
  available(
    @Param('sectorId', ParseIntPipe) sectorId: number,
  ): Promise<AttributeSummary[]> {
    return this.templates.available(sectorId);
  }

  @Post()
  @Roles(Role.ADMIN)
  add(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Body() dto: AddSectorAttributeDto,
  ): Promise<SectorTemplate> {
    return this.templates.add(actor, sectorId, dto);
  }

  @Put('order')
  @Roles(Role.ADMIN)
  reorder(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Body() dto: ReorderSectorAttributesDto,
  ): Promise<SectorTemplate> {
    return this.templates.reorder(actor, sectorId, dto);
  }

  @Patch(':attributeId')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Param('attributeId', ParseIntPipe) attributeId: number,
    @Body() dto: UpdateSectorAttributeDto,
  ): Promise<SectorTemplate> {
    return this.templates.update(actor, sectorId, attributeId, dto);
  }

  @Delete(':attributeId')
  @Roles(Role.ADMIN)
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('sectorId', ParseIntPipe) sectorId: number,
    @Param('attributeId', ParseIntPipe) attributeId: number,
  ): Promise<SectorTemplate> {
    return this.templates.remove(actor, sectorId, attributeId);
  }
}
