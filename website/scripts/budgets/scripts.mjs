import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Scripts a page asks for in its HTML. Browsers of today never fetch `nomodule` ones. */
export function scriptsIn(html) {
  const tags = [...html.matchAll(/<script\b[^>]*>/gi)].map((match) => match[0]);
  const sources = tags
    .filter((tag) => !/\bnomodule\b/i.test(tag))
    .map((tag) => /\bsrc="([^"]+)"/.exec(tag)?.[1])
    .filter((source) => source !== undefined);
  return [...new Set(sources)];
}

/** Gzip weight of the scripts at these addresses, read from the built folder. */
export function gzipBytes(out, addresses) {
  const files = new Set(addresses.map((address) => new URL(address, 'http://localhost').pathname));
  let total = 0;
  for (const file of files) total += gzipSync(readFileSync(join(out, file))).length;
  return total;
}
