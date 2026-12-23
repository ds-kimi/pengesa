import type { UserValue } from '../body/types.ts';
import type { NormalizedRequest } from '../types.ts';
import { ofQuery, ofTarget, sides } from './target.ts';

/** A name made of these alone does nothing in a query or a command. */
const PLAIN_NAME = /^[\w.:-]*$/;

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
 * look for them as they are. `url` is the target of the request.
 */
export function sentValues(request: NormalizedRequest, url: string): UserValue[] {
  const names = [...request.headers.keys()].filter((name) => !PLAIN_NAME.test(name));
  return [
    ...ofTarget(url),
    ...ofQuery(url),
    ...ofCookies(request.headers.get('cookie') ?? ''),
    ...names.map((name) => ({ source: 'header' as const, key: name, value: name })),
    ...[request.body, ...request.bodyOthers].flatMap(ofBody),
  ];
}
