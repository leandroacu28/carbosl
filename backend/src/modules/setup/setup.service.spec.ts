import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parseEnv, type Env } from '../../config/env';
import type { PrismaService } from '../../prisma/prisma.service';
import type { PasswordService } from '../auth/password.service';
import { INITIALIZED_KEY, SetupService } from './setup.service';

function setup(overrides: Record<string, string> = {}) {
  const env: Env = parseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'mysql://u:p@localhost:3310/db',
    JWT_SECRET: 'x'.repeat(32),
    ...overrides,
  });
  const prisma = {
    systemSetting: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockReturnValue('marker-op'),
    },
    user: { create: jest.fn().mockReturnValue('user-op') },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const passwords = { hash: jest.fn().mockResolvedValue('hashed') };
  const service = new SetupService(
    prisma as unknown as PrismaService,
    passwords as unknown as PasswordService,
    env,
  );
  return { service, prisma, passwords };
}

const marker = { key: INITIALIZED_KEY, value: 'x', updatedAt: new Date() };

describe('SetupService', () => {
  it('exposes the master username only while not initialized', async () => {
    const { service, prisma } = setup();
    await expect(service.status()).resolves.toEqual({
      initialized: false,
      masterUsername: 'lacuna',
    });

    prisma.systemSetting.findUnique.mockResolvedValue(marker);
    await expect(service.status()).resolves.toEqual({
      initialized: true,
      masterUsername: null,
    });
  });

  it('creates the marker and the MASTER user in one transaction', async () => {
    const { service, prisma, passwords } = setup({
      INIT_MASTER_USERNAME: 'LaCuna',
    });

    const result = await service.initialize();

    expect(passwords.hash).toHaveBeenCalledWith('demo');
    expect(prisma.$transaction).toHaveBeenCalledWith(['marker-op', 'user-op']);
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: { username: 'lacuna', passwordHash: 'hashed', role: 'MASTER' },
    });
    expect(result).toEqual({ initialized: true, masterUsername: null });
  });

  it('rejects a second initialization', async () => {
    const { service, prisma } = setup();
    prisma.systemSetting.findUnique.mockResolvedValue(marker);

    await expect(service.initialize()).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('maps a lost race (P2002) to a conflict', async () => {
    const { service, prisma } = setup();
    prisma.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(service.initialize()).rejects.toThrow(ConflictException);
  });

  it('does not disguise other database errors as a conflict', async () => {
    const { service, prisma } = setup();
    const failure = new Error('connection lost');
    prisma.$transaction.mockRejectedValue(failure);

    await expect(service.initialize()).rejects.toBe(failure);
  });

  it.each(['demo', 'short-pass1'])('refuses "%s" in production', async (password) => {
    const { service, prisma } = setup({
      NODE_ENV: 'production',
      INIT_MASTER_PASSWORD: password,
    });

    await expect(service.initialize()).rejects.toThrow(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('initializes in production with a custom password', async () => {
    const { service } = setup({
      NODE_ENV: 'production',
      INIT_MASTER_PASSWORD: 'twelve-chars',
    });

    await expect(service.initialize()).resolves.toMatchObject({
      initialized: true,
    });
  });
});
