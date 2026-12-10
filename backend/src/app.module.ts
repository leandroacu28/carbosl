import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { seconds, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AccessGuard } from './common/guards/access.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { PermissionProfilesModule } from './modules/permission-profiles/permission-profiles.module';
import { SetupModule } from './modules/setup/setup.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(env),
        PrismaModule,
        // Per IP, enforced only on the routes that apply ThrottlerGuard.
        ThrottlerModule.forRoot([{ limit: 5, ttl: seconds(60) }]),
        PermissionProfilesModule,
        UsersModule,
        CatalogModule,
        DashboardModule,
        AuthModule,
        SetupModule,
        HealthModule,
      ],
      providers: [
        // Order matters: authentication runs before authorization.
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    };
  }
}
