// Holds the built package to its size and start-up budgets. Run after
// `pnpm build`; CI does. The numbers it prints are the ones quoted in
// docs/benchmarks.md.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleSize } from './budgets/bundle.mjs';
import { coldStart, STARTS } from './budgets/coldstart.mjs';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'pengesa', 'dist');

// Edge entries, gzip. Vercel counts 1 MB against a Hobby Edge function and
// Cloudflare 3 MB against a free Worker, the application's own code
// included; the budget keeps pengesa to a small share of the smaller one.
const EDGE_GZIP_BUDGET = 60 * 1024;
const EDGE_ENTRIES = ['next-edge.js', 'hono-edge.js', 'fetch.js'];

// Milliseconds on a laptop, about twice what one measures. A shared CI
// runner measures three to four times slower (docs/benchmarks.md), so CI
// holds them at three times their value, as the benchmark files do.
const RUNNER = process.env.CI ? 3 : 1;
const COLD_START_BUDGET_MS = { node: 75 * RUNNER, edge: 60 * RUNNER };

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;

async function checkBundles() {
  let ok = true;
  for (const entry of EDGE_ENTRIES) {
    const size = await bundleSize(join(dist, entry));
    const within = size.gzip <= EDGE_GZIP_BUDGET;
    ok &&= within;
    console.log(
      `${within ? 'ok  ' : 'OVER'} bundle ${entry}: ${kb(size.minified)} minified, ${kb(size.gzip)} gzip (budget ${kb(EDGE_GZIP_BUDGET)})`,
    );
  }
  return ok;
}

function checkColdStarts() {
  let ok = true;
  for (const [name, entry] of [
    ['node', 'node.js'],
    ['edge', 'fetch.js'],
  ]) {
    const ms = coldStart(join(dist, entry), STARTS[name]);
    const within = ms <= COLD_START_BUDGET_MS[name];
    ok &&= within;
    console.log(
      `${within ? 'ok  ' : 'OVER'} cold start ${entry}: ${ms.toFixed(1)} ms (budget ${COLD_START_BUDGET_MS[name]} ms)`,
    );
  }
  return ok;
}

if (!existsSync(join(dist, 'index.js'))) {
  console.error('packages/pengesa/dist is missing: run `pnpm build` first');
  process.exit(1);
}
const bundles = await checkBundles();
const starts = checkColdStarts();
if (!bundles || !starts) process.exit(1);
