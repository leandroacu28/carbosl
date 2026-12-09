import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from './roles.guard';

function run(required: Role[] | undefined, role?: Role): boolean {
  const reflector = {
    getAllAndOverride: () => required,
  } as unknown as Reflector;
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({
        user: role && { id: 1, username: 'someone', role },
      }),
    }),
  } as unknown as ExecutionContext;
  return new RolesGuard(reflector).canActivate(context);
}

describe('RolesGuard', () => {
  it('allows routes without role restrictions', () => {
    expect(run(undefined, Role.EMPLOYEE)).toBe(true);
  });

  it('allows a listed role', () => {
    expect(run([Role.ADMIN], Role.ADMIN)).toBe(true);
  });

  it('allows MASTER even when it is not listed', () => {
    expect(run([Role.EMPLOYEE], Role.MASTER)).toBe(true);
    expect(run([], Role.MASTER)).toBe(true);
  });

  it('rejects a role that is not listed', () => {
    expect(() => run([Role.ADMIN], Role.EMPLOYEE)).toThrow(ForbiddenException);
  });

  it('rejects a request without a user', () => {
    expect(() => run([Role.ADMIN])).toThrow(ForbiddenException);
  });
});
