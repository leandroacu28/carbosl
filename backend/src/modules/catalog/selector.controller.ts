import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SelectorSearchDto } from './dto/selector.dto';
import { SelectorService, type SelectorResult } from './selector.service';

/**
 * Product selector for the technical advisor. It only reads, so every
 * signed-in user can use it. POST because the filters are structured.
 */
@ApiTags('catalog')
@Controller('selector')
export class SelectorController {
  constructor(private readonly selector: SelectorService) {}

  @Post('search')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Body() dto: SelectorSearchDto): Promise<SelectorResult> {
    return this.selector.search(dto);
  }
}
