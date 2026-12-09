import {
  ForbiddenException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Blocks cross-site writes, including login CSRF. Sec-Fetch-Site is set by the
 * browser and cannot be forged by a page; Origin is not compared with Host
 * because the Next.js rewrite replaces Host. Requiring JSON covers browsers
 * without Sec-Fetch-Site: a form cannot send it, and fetch needs a preflight.
 */
export function requestGuard(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw new ForbiddenException('No se permiten solicitudes de otros sitios.');
  }
  if (hasBody(req) && mediaType(req) !== 'application/json') {
    throw new UnsupportedMediaTypeException(
      'El contenido debe enviarse en formato JSON.',
    );
  }
  next();
}

function hasBody(req: Request): boolean {
  if (req.headers['transfer-encoding'] !== undefined) {
    return true;
  }
  return Number(req.headers['content-length'] ?? 0) > 0;
}

function mediaType(req: Request): string | undefined {
  return req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
}
