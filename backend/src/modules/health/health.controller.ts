import {
  Controller,
  Get,
  Header,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      // Server-side log only. It tells an unreachable server from rejected
      // credentials; Prisma names the host and user, never the password.
      this.logger.warn(
        `Database check failed: ${error instanceof Error ? error.message.trim().split('\n').at(-1) : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        'La base de datos no está disponible.',
      );
    }
    return { status: 'ok' };
  }
}
