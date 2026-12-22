// Writes `changes.json`, beside `out/` and never in it: a fingerprint of what each address says.
// Two of them, from two builds, tell which pages a search engine should read again.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const site = join(import.meta.dirname, '../..');

/** What a page says: its Markdown, its title and its description. Not its styles or its menu. */
function fingerprint(out, path) {
  const name = path === '/' ? '/index' : path;
  const html = readFileSync(join(out, `${name}.html`), 'utf8');
  const title = html.match(/<title>([^<]*)/)?.[1];
  const description = html.match(/<meta name="description" content="([^"]*)/)?.[1];
  const text = readFileSync(join(out, `${name}.md`), 'utf8');
  return createHash('sha256').update([title, description, text].join('\0')).digest('hex');
}

/** The addresses are those of the sitemap: what is left out of it is not announced either. */
export function changesOf(out) {
  const sitemap = readFileSync(join(out, 'sitemap.xml'), 'utf8');
  const addresses = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, address]) => address);
  return Object.fromEntries(
    addresses.map((address) => [address, fingerprint(out, new URL(address).pathname)]),
  );
}

if (import.meta.main) {
  const text = JSON.stringify(changesOf(join(site, 'out')), null, 2);
  writeFileSync(join(site, 'changes.json'), `${text}\n`);
}
