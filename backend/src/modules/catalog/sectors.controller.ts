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
  CreateSectorDto,
  ListSectorsDto,
  UpdateSectorDto,
} from './dto/sector.dto';
import {
  SectorsService,
  type SectorDetailView,
  type SectorView,
} from './sectors.service';

/** Every signed-in user can read the catalog; MASTER and ADMIN edit it. */
@ApiTags('catalog')
@Controller('sectors')
export class SectorsController {
  constructor(private readonly sectors: SectorsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListSectorsDto): Promise<Page<SectorView>> {
    return this.sectors.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Param('id', ParseIntPipe) id: number): Promise<SectorDetailView> {
    return this.sectors.get(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateSectorDto,
  ): Promise<SectorView> {
    return this.sectors.create(actor, dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSectorDto,
  ): Promise<SectorDetailView> {
    return this.sectors.update(actor, id, dto);
  }
}
