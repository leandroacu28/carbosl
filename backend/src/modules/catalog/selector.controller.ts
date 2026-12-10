import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PermissionSection } from '@prisma/client';
import { RequireSection } from '../../common/decorators';
import { SelectorSearchDto } from './dto/selector.dto';
import { SelectorService, type SelectorResult } from './selector.service';

/**
 * Product selector for the technical advisor. POST because the filters are
 * structured, but it only reads, so READ in SELECTOR is enough.
 */
@ApiTags('catalog')
@Controller('selector')
export class SelectorController {
  constructor(private readonly selector: SelectorService) {}

  @Post('search')
  @RequireSection(PermissionSection.SELECTOR, 'READ')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Body() dto: SelectorSearchDto): Promise<SelectorResult> {
    return this.selector.search(dto);
  }
}
