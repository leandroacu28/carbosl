import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { config as loadEnvFile } from 'dotenv';
import { AppModule } from './app.module';
import { APP_OPTIONS, setupApp } from './app.setup';
import { parseEnv } from './config/env';

async function bootstrap(): Promise<void> {
  loadEnvFile({ quiet: true });
  const env = parseEnv(process.env);
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(env),
    { ...APP_OPTIONS, abortOnError: false },
  );
  setupApp(app);

  if (env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('ERP API')
      .setVersion('0.1.0')
      .addCookieAuth('erp_token')
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, config),
    );
  }

  await app.listen(env.PORT);
  new Logger('Bootstrap').log(`API listening on port ${env.PORT}`);
}

bootstrap().catch((error: unknown) => {
  new Logger('Bootstrap').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});
