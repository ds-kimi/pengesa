import type { UserValue } from './body/types.ts';
import type { NormalizedRequest } from './types.ts';

/** A name made of these alone does nothing in a query or a command. */
const PLAIN_NAME = /^[\w.:-]*$/;

/** The two sides of `a=1`; a part with no `=` is a name. */
function sides(part: string): [name: string, value: string] {
  const at = part.indexOf('=');
  return at === -1 ? [part, ''] : [part.slice(0, at), part.slice(at + 1)];
}

/** Names and values of the query that are another text before they are decoded. */
function ofQuery(rawQuery: string): UserValue[] {
  if (!/[%+]/.test(rawQuery)) return [];
  return rawQuery.split('&').flatMap((pair) => {
    const [key, value] = sides(pair);
    const coded = [key, value].filter((text) => /[%+]/.test(text));
    return coded.map((text) => ({ source: 'query' as const, key, value: text }));
  });
}

/** Cookie values before they are decoded, and the names that are more than a name. */
function ofCookies(header: string): UserValue[] {
  return header.split(';').flatMap((part) => {
    const [key, value] = sides(part).map((text) => text.trim()) as [string, string];
    // Koa cuts the quotes around a value; without them it is also a part of the one that has them.
    const bare = value.replace(/^"(.*)"$/s, '$1');
    const texts = [...(bare.includes('%') ? [bare] : []), ...(PLAIN_NAME.test(key) ? [] : [key])];
    return texts.map((text) => ({ source: 'cookie' as const, key, value: text }));
  });
}

/**
 * The body whole, for an application that stores it as it came. Its values
 * say as much unless something in it is escaped. Without a quote it leaves no
 * string, and `id=1` would be found in the query of the developer.
 */
function ofBody(body: string | undefined): UserValue[] {
  if (!body?.includes("'") || !/[\\%+]/.test(body)) return [];
  return [{ source: 'body', key: '', value: body }];
}

/**
 * Texts of the request nobody has decoded. Koa hands over a cookie as it was
 * sent, and an access log writes `req.url`: one `%41` next to the quote, and
 * the decoded value is not in the query. They are for the sinks alone, which
 * look for them as they are.
 */
export function sentValues(request: NormalizedRequest): UserValue[] {
  const names = [...request.headers.keys()].filter((name) => !PLAIN_NAME.test(name));
  return [
    ...ofQuery(request.rawQuery),
    ...ofCookies(request.headers.get('cookie') ?? ''),
    ...names.map((name) => ({ source: 'header' as const, key: name, value: name })),
    ...[request.body, ...request.bodyOthers].flatMap(ofBody),
  ];
}
