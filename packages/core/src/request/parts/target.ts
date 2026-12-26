import { web } from '../../web.ts';
import type { UserValue } from '../body/types.ts';

/** The two sides of `a=1`; a part with no `=` is a name. */
export function sides(part: string): [name: string, value: string] {
  const at = part.indexOf('=');
  return at === -1 ? [part, ''] : [part.slice(0, at), part.slice(at + 1)];
}

/**
 * The target whole, for a log, with what stands after a `#` and before the
 * path; and its path as `new URL()` writes it, where `"` is `%22`, with each
 * segment a handler may cut out of that.
 */
export function ofTarget(url: string): UserValue[] {
  if (!url.includes("'")) return [];
  const texts = new Set([url]);
  try {
    const { pathname } = new web.URL(url.startsWith('/') ? `http://h${url}` : url);
    for (const text of [pathname, ...pathname.split('/')]) if (text.includes("'")) texts.add(text);
  } catch {
    // No URL to the application either.
  }
  return [...texts].map((value) => ({ source: 'path', key: '', value }));
}

/** Names and values of the query that are another text before they are decoded. */
export function ofQuery(url: string): UserValue[] {
  if (!/[%+]/.test(url)) return [];
  // Cut at the first `?` by hand, at the first of the three by Fastify.
  const starts = new Set([url.indexOf('?'), url.search(/[?#;]/)]);
  const pairs = [...starts].flatMap((at) => (at < 0 ? [] : url.slice(at + 1).split('&')));
  return pairs.flatMap((pair) => {
    const [key, value] = sides(pair);
    const coded = [key, value].filter((text) => /[%+]/.test(text));
    return coded.map((text) => ({ source: 'query' as const, key, value: text }));
  });
}
