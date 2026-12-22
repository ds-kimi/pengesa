// Holds the built site to its speed budget. Run after `pnpm build`; CI does.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { measure } from './budgets/lighthouse.mjs';
import * as limits from './budgets/limits.mjs';
import { gzipBytes, scriptsIn } from './budgets/scripts.mjs';
import { serve } from './serve.mjs';

const site = join(import.meta.dirname, '..');
const out = join(site, 'out');
let failed = false;

function report(ok, text) {
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'OVER'} ${text}`);
}

function checkScripts(seen) {
  const { dependencies } = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8'));
  const baseline = JSON.parse(readFileSync(join(site, 'scripts/budgets/baseline.json'), 'utf8'));
  if (baseline.next !== dependencies.next) {
    report(false, `baseline.json is for Next ${baseline.next}: run \`pnpm budgets:baseline\``);
    return;
  }
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  const above = gzipBytes(out, [...scriptsIn(html), ...seen]) - baseline.scriptBytes;
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;
  report(
    above <= limits.HOME_SCRIPT_BYTES,
    `/ JavaScript: ${kb(above)} gzip above an empty page of ${kb(baseline.scriptBytes)} (budget ${kb(limits.HOME_SCRIPT_BYTES)})`,
  );
}

async function checkPage(origin, page) {
  const result = await measure(origin + page, limits.RUNS);
  // Blocking time follows the speed of the machine: without it, two runs cannot be compared.
  console.log(`     ${page} measured on a machine of speed ${Math.round(result.speed)}`);
  for (const [name, min] of Object.entries(limits.SCORES)) {
    const score = result.scores[name];
    report(score >= min, `${page} ${name}: ${score} (at least ${min})`);
  }
  for (const [name, { label, max, unit }] of Object.entries(limits.METRICS)) {
    const value = result.metrics[name];
    report(
      value <= max,
      `${page} ${label}: ${Number(value.toFixed(3))}${unit} (at most ${max}${unit})`,
    );
  }
  report(result.fonts <= limits.FONT_FILES, `${page} font files: ${result.fonts}`);
  if (page === '/') checkScripts(result.scripts);
}

if (!existsSync(join(out, 'index.html'))) {
  console.error('out/ is missing: run `pnpm build` first');
  process.exit(1);
}
const server = await serve({ out });
try {
  for (const page of limits.PAGES) await checkPage(server.url, page);
} finally {
  server.close();
}
if (failed) process.exitCode = 1;
