import { ArgumentsHost } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter, isWriteConflict } from './all-exceptions.filter';

function prismaError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
    meta,
  });
}

function respond(exception: unknown) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ method: 'PATCH', path: '/tags/1' }),
      getResponse: () => ({ headersSent: false, status }),
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return { status, json };
}

describe('AllExceptionsFilter write conflicts', () => {
  const conflict = {
    statusCode: 409,
    message:
      'Otra persona modificó los datos al mismo tiempo. Intente de nuevo.',
  };

  it('answers 409 for a Prisma transaction conflict (P2034)', () => {
    const { status, json } = respond(prismaError('P2034'));
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith(conflict);
  });

  it('answers 409 for a MySQL deadlock in a raw query (1213)', () => {
    const { status, json } = respond(prismaError('P2010', { code: '1213' }));
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith(conflict);
  });

  it('leaves other raw query failures as internal errors', () => {
    expect(isWriteConflict(prismaError('P2010', { code: '1062' }))).toBe(false);
    expect(isWriteConflict(new Error('Deadlock'))).toBe(false);
    const { status } = respond(prismaError('P2010', { code: '1064' }));
    expect(status).toHaveBeenCalledWith(500);
  });
});
