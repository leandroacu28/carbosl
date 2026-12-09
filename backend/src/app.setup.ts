import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { requestGuard } from './common/request-guard.middleware';

/** Nest's default parsers also accept urlencoded forms, so they are disabled. */
export const APP_OPTIONS = { bodyParser: false } as const;

/** HTTP pipeline shared by the real server and the HTTP tests. */
export function setupApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  // The Next.js rewrite proxies from the same host, so only loopback may set
  // X-Forwarded-For.
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  app.use(requestGuard);
  app.useBodyParser('json');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();
}
