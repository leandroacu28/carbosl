import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { normalizeUsername } from '../../common/username';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { PasswordService } from '../auth/password.service';

export const INITIALIZED_KEY = 'system.initialized';
/** Also rejects the development default. */
const MIN_PRODUCTION_PASSWORD_LENGTH = 12;

export interface SetupStatus {
  initialized: boolean;
  masterUsername: string | null;
}

@Injectable()
export class SetupService {
  private readonly logger = new Logger(SetupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async status(): Promise<SetupStatus> {
    const initialized = await this.isInitialized();
    return {
      initialized,
      masterUsername: initialized
        ? null
        : normalizeUsername(this.env.INIT_MASTER_USERNAME),
    };
  }

  async initialize(): Promise<SetupStatus> {
    if (await this.isInitialized()) {
      throw this.alreadyInitialized();
    }
    if (
      this.env.NODE_ENV === 'production' &&
      this.env.INIT_MASTER_PASSWORD.length < MIN_PRODUCTION_PASSWORD_LENGTH
    ) {
      throw new ForbiddenException(
        `No se puede inicializar el sistema en producción: INIT_MASTER_PASSWORD debe tener al menos ${MIN_PRODUCTION_PASSWORD_LENGTH} caracteres y no ser la contraseña predeterminada. Configúrela y reinicie el servidor.`,
      );
    }

    const passwordHash = await this.passwords.hash(
      this.env.INIT_MASTER_PASSWORD,
    );
    try {
      // The marker goes first: its primary key serializes concurrent calls,
      // so the loser fails before creating a user.
      await this.prisma.$transaction([
        this.prisma.systemSetting.create({
          data: { key: INITIALIZED_KEY, value: new Date().toISOString() },
        }),
        this.prisma.user.create({
          data: {
            username: normalizeUsername(this.env.INIT_MASTER_USERNAME),
            passwordHash,
            role: Role.MASTER,
          },
        }),
      ]);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.alreadyInitialized();
      }
      throw error;
    }

    this.logger.log('System initialized');
    return { initialized: true, masterUsername: null };
  }

  private async isInitialized(): Promise<boolean> {
    const marker = await this.prisma.systemSetting.findUnique({
      where: { key: INITIALIZED_KEY },
    });
    return marker !== null;
  }

  private alreadyInitialized(): ConflictException {
    return new ConflictException('El sistema ya fue inicializado.');
  }
}
