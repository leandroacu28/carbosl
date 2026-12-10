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
  CreateSectorDto,
  ListSectorsDto,
  UpdateSectorDto,
} from './dto/sector.dto';
import {
  SectorsService,
  type SectorDetailView,
  type SectorView,
} from './sectors.service';

/** Reading needs READ in the section and editing FULL; see RequireSection. */
@ApiTags('catalog')
@Controller('sectors')
export class SectorsController {
  constructor(private readonly sectors: SectorsService) {}

  @Get()
  @RequireSection(PermissionSection.SECTORS, 'READ')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListSectorsDto): Promise<Page<SectorView>> {
    return this.sectors.list(query);
  }

  @Get(':id')
  @RequireSection(PermissionSection.SECTORS, 'READ')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<SectorDetailView> {
    return this.sectors.get(id);
  }

  @Post()
  @RequireSection(PermissionSection.SECTORS, 'FULL')
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateSectorDto,
  ): Promise<SectorView> {
    return this.sectors.create(actor, dto);
  }

  @Patch(':id')
  @RequireSection(PermissionSection.SECTORS, 'FULL')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSectorDto,
  ): Promise<SectorDetailView> {
    return this.sectors.update(actor, id, dto);
  }
}
