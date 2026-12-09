import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

export interface ErrorBody {
  statusCode: number;
  message: string;
  /** Field-level validation details, only present on 400 responses. */
  details?: string[];
  /** Request field that caused the error, when it is known. */
  field?: string;
}

const INTERNAL_MESSAGE = 'Se produjo un error interno. Inténtelo nuevamente.';
const DATABASE_MESSAGE =
  'La base de datos no está disponible. Inténtelo nuevamente en unos minutos.';

/** Messages for errors raised by the framework, which are in English. */
const FRAMEWORK_MESSAGES: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'La solicitud no es válida.',
  [HttpStatus.UNAUTHORIZED]: 'La sesión no es válida o ha expirado.',
  [HttpStatus.FORBIDDEN]: 'No tiene permisos para realizar esta acción.',
  [HttpStatus.NOT_FOUND]: 'El recurso solicitado no existe.',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'La solicitud es demasiado grande.',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]:
    'El formato de la solicitud no es compatible.',
  [HttpStatus.TOO_MANY_REQUESTS]:
    'Demasiados intentos. Espere un minuto y vuelva a intentarlo.',
};

/** Malformed JSON, undecodable URL parameters and built-in Parse*Pipe errors. */
const FRAMEWORK_BAD_REQUEST = /JSON|decode param|^Validation failed/;

const WRITE_CONFLICT_MESSAGE =
  'Otra persona modificó los datos al mismo tiempo. Intente de nuevo.';

/** Prisma codes that mean 'the database cannot be reached'. */
const UNAVAILABLE_CODES = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2024',
]);

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const body = this.toBody(exception);

    if (body.statusCode >= 500 && !(exception instanceof HttpException)) {
      this.logger.error(
        `${request.method} ${request.path} failed`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ErrorBody {
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }
    if (isDatabaseUnavailable(exception)) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: DATABASE_MESSAGE,
      };
    }
    if (isWriteConflict(exception)) {
      return {
        statusCode: HttpStatus.CONFLICT,
        message: WRITE_CONFLICT_MESSAGE,
      };
    }
    const clientStatus = clientErrorStatus(exception);
    if (clientStatus !== undefined) {
      return {
        statusCode: clientStatus,
        message:
          FRAMEWORK_MESSAGES[clientStatus] ?? 'La solicitud no es válida.',
      };
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: INTERNAL_MESSAGE,
    };
  }

  private fromHttpException(exception: HttpException): ErrorBody {
    const statusCode = exception.getStatus();
    const payload = exception.getResponse();
    const { message, field }: { message?: unknown; field?: unknown } =
      typeof payload === 'string' ? { message: payload } : payload;

    // ValidationPipe reports an array of messages.
    if (Array.isArray(message)) {
      return {
        statusCode,
        message: 'Los datos enviados no son válidos.',
        details: message.map(String),
      };
    }
    const isOwnMessage =
      typeof message === 'string' && !isFrameworkException(exception, message);
    return {
      statusCode,
      message: isOwnMessage
        ? message
        : (FRAMEWORK_MESSAGES[statusCode] ?? INTERNAL_MESSAGE),
      ...(typeof field === 'string' && { field }),
    };
  }
}

/**
 * Framework errors (unknown route, malformed JSON, throttling) carry English
 * text that can expose parser internals, so it is replaced.
 */
function isFrameworkException(
  exception: HttpException,
  message: string,
): boolean {
  const status = exception.getStatus();
  return (
    status === Number(HttpStatus.TOO_MANY_REQUESTS) ||
    status === Number(HttpStatus.PAYLOAD_TOO_LARGE) ||
    (status === Number(HttpStatus.BAD_REQUEST) &&
      FRAMEWORK_BAD_REQUEST.test(message)) ||
    (status === Number(HttpStatus.NOT_FOUND) &&
      message.startsWith('Cannot ')) ||
    message === exception.constructor.name.replace(/Exception$/, '')
  );
}

/** Express middleware (body-parser) raises http-errors, not HttpException. */
function clientErrorStatus(exception: unknown): number | undefined {
  if (!(exception instanceof Error) || !('expose' in exception)) {
    return undefined;
  }
  const status = (exception as { status?: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 500
    ? status
    : undefined;
}

/**
 * A deadlock or write conflict between concurrent transactions: MySQL rolled
 * this one back, so retrying is safe. Prisma reports it as P2034, or as a
 * failed raw query (P2010) carrying MySQL error 1213.
 */
export function isWriteConflict(exception: unknown): boolean {
  if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }
  if (exception.code === 'P2034') {
    return true;
  }
  const meta = exception.meta as { code?: unknown } | undefined;
  return exception.code === 'P2010' && String(meta?.code) === '1213';
}

function isDatabaseUnavailable(exception: unknown): boolean {
  if (exception instanceof Prisma.PrismaClientInitializationError) {
    return true;
  }
  return (
    exception instanceof Prisma.PrismaClientKnownRequestError &&
    UNAVAILABLE_CODES.has(exception.code)
  );
}
