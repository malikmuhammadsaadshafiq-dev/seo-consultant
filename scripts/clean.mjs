#!/usr/bin/env node
/** Remove build and coverage output. */
import { rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

for (const target of ['dist', 'coverage', '.vitest']) {
  await rm(join(root, target), { recursive: true, force: true });
  console.log(`  removed ${target}`);
}
