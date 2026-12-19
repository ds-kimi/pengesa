// One real run of the demo shop in a given mode: the SQL injection sent with
// curl, the shop's own log lines, and every attack of `attack.mjs` with its
// result. Nothing in the recording is written by hand; it all comes from here.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PAYLOAD = "' UNION SELECT email, password_hash FROM users --";

const load = (demo, file) => import(pathToFileURL(join(demo, 'attack', file)).href);

/** Runs curl for real and returns the command line as typed and what it printed. */
function curl(url) {
  const args = ['-s', '--get', '--data-urlencode', `q=${PAYLOAD}`, `${url}/api/search`];
  const output = execFileSync('curl', args, { encoding: 'utf8' });
  const shown = args.map((arg) => (/[\s']/.test(arg) ? `"${arg}"` : arg));
  return { command: `curl ${shown.join(' ')}`, output: output.trim() };
}

async function attackAll(demo, shop, internal) {
  const { INJECTION } = await load(demo, 'attacks/injection.mjs');
  const { NORMAL } = await load(demo, 'normal.mjs');
  let normal = 0;
  for (const visit of NORMAL) normal += (await visit(shop)) ? 1 : 0;
  const attacks = [];
  for (const attack of INJECTION)
    attacks.push({ name: attack.name, exploited: await attack.run(shop, internal) });
  return { normal: `${normal}/${NORMAL.length}`, attacks };
}

/**
 * Starts the built shop with `env`, sends the curl, then normal traffic and
 * the injection attacks. Returns the curl, the shop's pengesa log lines, its
 * events and the attack results. The shop is stopped before it returns.
 */
export async function recordShop(demo, env) {
  const { startShop } = await load(demo, 'server.mjs');
  const { startInternal } = await load(demo, 'internal.mjs');
  const internal = await startInternal();
  const shop = await startShop(demo, env);
  try {
    const request = curl(shop.url);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const lines = shop.output().split('\n');
    const log = lines.filter(
      (line) => line.startsWith('[pengesa]') || line.includes('Blocked by pengesa'),
    );
    const results = await attackAll(demo, shop, internal);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { request, log, results, events: shop.events() };
  } finally {
    await shop.stop();
    await internal.close();
  }
}
