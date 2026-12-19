#!/usr/bin/env node
// Attacks the demo shop three times, with pengesa off, in monitor mode and
// in block mode, and prints what each attack got. Exits with 1 when a
// result differs from the expected one, so CI can run it as a test.
// Everything stays on 127.0.0.1. Build the shop first: `pnpm demo` at the
// root of the repository does both.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startInternal } from './attack/internal.mjs';
import { runAll } from './attack/run.mjs';
import { startShop } from './attack/server.mjs';
import { MODES, printTable } from './attack/table.mjs';

const dir = dirname(fileURLToPath(import.meta.url));

async function main() {
  const internal = await startInternal();
  const results = {};
  try {
    for (const mode of MODES) {
      const shop = await startShop(dir, mode.env);
      try {
        results[mode.name] = await runAll(shop, internal);
      } finally {
        await shop.stop();
      }
    }
  } finally {
    await internal.close();
  }
  console.log('');
  if (!printTable(results)) {
    console.error('\nA result differs from the expected one (marked !!).');
    process.exitCode = 1;
  }
}

await main();
