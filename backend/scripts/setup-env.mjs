// Completes the local development .env: adds NODE_ENV and a random JWT_SECRET
// when they are missing or invalid. Every other line is preserved and no value
// is ever printed. Run it with: npm run setup:env
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';

const MIN_SECRET_LENGTH = 32;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(process.argv[2] ?? join(root, '.env'));

if (!existsSync(target)) {
  copyFileSync(join(root, '.example.env'), target);
  console.log('Created the file from .example.env. Set DATABASE_URL in it.');
}

const original = readFileSync(target, 'utf8').replace(/^﻿/, '');
const current = parse(original);
const updates = {};

if (!['development', 'test', 'production'].includes(current.NODE_ENV)) {
  updates.NODE_ENV = 'development';
}
if ((current.JWT_SECRET ?? '').length < MIN_SECRET_LENGTH) {
  updates.JWT_SECRET = randomBytes(48).toString('base64url');
}

const keys = Object.keys(updates);
if (keys.length === 0) {
  console.log('Nothing to change: NODE_ENV and JWT_SECRET are already valid.');
} else {
  const kept = original
    .split(/\r?\n/)
    .filter(
      (line) =>
        !keys.some((key) =>
          new RegExp(`^\\s*(export\\s+)?${key}\\s*[=:]`).test(line),
        ),
    );
  while (kept.length > 0 && kept.at(-1).trim() === '') kept.pop();
  const added = keys.map((key) => `${key}=${updates[key]}`);
  writeFileSync(target, `${[...kept, ...added].join('\n')}\n`);
  console.log(`Updated: ${keys.join(', ')}.`);
}
