import { Controller, Get, Header, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../../common/decorators';
import { SetupService, type SetupStatus } from './setup.service';

@ApiTags('setup')
@Public()
@Controller('setup')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  status(): Promise<SetupStatus> {
    return this.setup.status();
  }

  @UseGuards(ThrottlerGuard)
  @Post('init')
  initialize(): Promise<SetupStatus> {
    return this.setup.initialize();
  }
}
