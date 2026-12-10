import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionSection } from '@prisma/client';
import { RequireSection } from '../../common/decorators';
import { DashboardService, type DashboardSummary } from './dashboard.service';

/** Home page figures; they describe products, so they need READ there. */
@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @RequireSection(PermissionSection.PRODUCTS, 'READ')
  @Header('Cache-Control', 'no-store')
  summary(): Promise<DashboardSummary> {
    return this.dashboard.summary();
  }
}
