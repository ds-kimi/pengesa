import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

// These tests read what `pnpm build` wrote: what a search engine gets, not what the code means.
export const out = join(import.meta.dirname, '../out');
if (!existsSync(join(out, 'index.html'))) throw new Error('out/ is missing: run `pnpm build`');

export const read = (file: string) => readFileSync(join(out, file), 'utf8');

const signs: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
const plain = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#x27);/g, (_, name) => signs[name] ?? '');

export interface Built {
  path: string;
  html: string;
  title: string;
  /** By name or property. */
  meta: Map<string, string>;
  canonical: string | undefined;
  data: Record<string, unknown>[];
}

function readPage(file: string): Built {
  const html = read(file);
  const meta = html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g);
  const data = html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g);
  return {
    path: file === 'index.html' ? '/' : `/${file.replace(/\.html$/, '')}`,
    html,
    title: plain(html.match(/<title>([^<]*)/)?.[1] ?? ''),
    meta: new Map([...meta].map(([, name = '', value = '']) => [name, plain(value)])),
    canonical: html.match(/<link rel="canonical" href="([^"]+)"/)?.[1],
    data: [...data].map(([, text = '']) => JSON.parse(text)),
  };
}

/** Every page of the build but the ones for a mistyped address. */
export const pages: Built[] = readdirSync(out, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.html') && !/^(?:404|_not-found)/.test(file))
  .map((file) => readPage(file.replaceAll(sep, '/')));

/** The address of each page of the sitemap, with its date. */
export const sitemap = new Map(
  [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+))?/g)].map(
    ([, address = '', day]) => [address, day],
  ),
);
