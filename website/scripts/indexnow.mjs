// Tells the search engines that share IndexNow which pages changed between two builds.
//   node scripts/indexnow.mjs <old changes.json> <new changes.json> [--send]
// Without --send it only prints them. INDEXNOW_KEY is the key. It never exits with an error:
// an engine that is not told finds the page later, by the sitemap.
import { existsSync, readFileSync } from 'node:fs';
import { announcement, compare } from './seo/compare.mjs';

const ENGINE = process.env.INDEXNOW_ENDPOINT ?? 'https://api.indexnow.org/indexnow';
const MOST = 10_000;

/** No file yet is a first build: every page is new. */
function read(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

async function send(addresses, key) {
  const response = await fetch(ENGINE, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(announcement(addresses, key)),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`answered ${response.status}`);
}

async function main([before, after], sending) {
  if (!before || !existsSync(after ?? '')) throw new Error('needs two files: the old, the new');
  const found = compare(read(before), read(after));
  for (const [how, addresses] of Object.entries(found)) {
    for (const address of addresses) console.log(`${how.padEnd(8)}${address}`);
  }
  const addresses = Object.values(found).flat();
  if (!addresses.length) return console.log('No page changed');
  if (!sending) return console.log(`${addresses.length} to send, with --send`);
  const key = process.env.INDEXNOW_KEY;
  if (!key) return console.log('Not sent: INDEXNOW_KEY is not set');
  for (let at = 0; at < addresses.length; at += MOST) {
    await send(addresses.slice(at, at + MOST), key);
  }
  console.log(`${addresses.length} sent`);
}

const given = process.argv.slice(2);
await main(
  given.filter((one) => !one.startsWith('--')),
  given.includes('--send'),
).catch((error) => console.error(`IndexNow: ${error.message}. Nothing else is affected.`));
