import { z } from 'zod';
import { USERNAME_PATTERN } from '../common/username';

const envSchema = z.object({
  // No default: a forgotten value must not silently relax production rules.
  NODE_ENV: z.enum(['development', 'test', 'production'], {
    error: 'is required and must be development, test, or production',
  }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z
    .string({ error: 'is required' })
    .regex(/^mysql:\/\//, 'must be a mysql:// connection string'),
  JWT_SECRET: z
    .string({ error: 'is required' })
    .min(32, 'must be at least 32 characters long'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(28800),
  INIT_MASTER_USERNAME: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      USERNAME_PATTERN,
      'must be 1 to 64 characters: a-z, 0-9, dot, underscore, or hyphen',
    )
    .default('lacuna'),
  INIT_MASTER_PASSWORD: z.string().min(1).max(128).default('demo'),
});

export type Env = z.infer<typeof envSchema>;

/** Validates the environment. Error messages never include variable values. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `Invalid environment configuration:\n${details}\nCopy backend/.example.env to backend/.env and complete it.`,
    );
  }
  return result.data;
}
