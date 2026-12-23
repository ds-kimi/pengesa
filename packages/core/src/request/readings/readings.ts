import { percentDecode, percentDecodeDeep } from '../../decode/percent.ts';
import { canonicalPath } from '../paths.ts';

/** A slash that was sent encoded, in `pathReadings`. A character no text uses. */
export const INNER_SLASH = '\ue000';

/**
 * The path of a router that splits before it decodes and knows no `..`, as
 * Express and Fastify do: `/orders/7%2Fx/refund` is the refund of `7/x`, not
 * a path of four segments.
 */
export function literalPath(rawPath: string): string {
  const segments = rawPath.split('/').map((segment) => percentDecodeDeep(segment));
  return segments.map((segment) => segment.replace(/[/\\]/g, INNER_SLASH)).join('/');
}

/**
 * The path as `new URL()` resolves it, which is what Hono and every handler
 * of a Fetch request route by: `..` takes back an empty segment too, so
 * `/api//../admin` is `/api/admin`, where a server that joins the slashes
 * first answers `/admin`.
 */
function urlPath(rawPath: string): string {
  const out: string[] = [];
  for (const segment of rawPath.split(/[/\\]/).slice(1)) {
    const dots = segment.replace(/%2e/gi, '.');
    if (dots === '..') out.pop();
    else if (dots !== '.') out.push(segment);
  }
  return `/${out.join('/')}`;
}

const NEXT_DATA = '/_next/data/';

/**
 * Adds the page behind an address of Next.js: `/_next/data/<build>/admin.json`
 * is what `/admin` shows, as JSON, and any client can ask for it by hand.
 */
function withPage(paths: readonly string[]): string[] {
  const out = new Set(paths);
  for (const path of paths) {
    const at = path.indexOf(NEXT_DATA);
    const page = at === -1 ? -1 : path.indexOf('/', at + NEXT_DATA.length);
    if (page === -1) continue;
    const name = path.slice(page).replace(/(?:\.json)?\/?$/, '');
    out.add(path.slice(0, at) + (name === '/index' ? '/' : name) || '/');
  }
  return [...out];
}

/**
 * Every path a router may take `rawPath` for, `canonicalPath` first. To
 * `/users/..%2F..%2Fhealth` one server answers `/health`, and Express runs
 * `/users/:id`; before version 5 Fastify ends the path at `;`. What opens a
 * path (`allow`) must match them all, what guards one (`restrict`, a rate
 * limit) any of them.
 */
export function pathReadings(rawPath: string): readonly string[] {
  // Two paths in one target, put together by `splitTarget`: no other path has a `?`.
  if (rawPath.startsWith('/?')) return ['/', ...pathReadings(rawPath.slice(2))];
  // Fastify 4 does not look at the first character: to `GET *admin` it runs `/admin`.
  if (/^\/\*./.test(rawPath)) return [rawPath, ...pathReadings(`/${rawPath.slice(2)}`)];
  const path = canonicalPath(rawPath);
  if (!/[%\\;]|\/\.\.?(?:\/|$)/.test(rawPath)) return withPage([path]);
  const cut = rawPath.split(';', 1)[0] as string;
  const literal = [rawPath, cut, urlPath(rawPath)].map(literalPath);
  // Resolved as well, for a proxy that resolves `..` in front of such a router.
  return withPage([path, canonicalPath(cut), ...literal, ...literal.map(canonicalPath)]);
}

/** The escape of a letter, a digit, `-`, `.`, `_` or `~`, which no client has a reason to send. */
const NEEDLESS = /%(?=2[de]|3\d|[46][1-9a-f]|[57][\da]|5f|7e)/gi;

/**
 * The path as a router compares it with a route before it decodes anything:
 * Express runs `/:slug` for `/%68ealth`, every router does for
 * `/%2568ealth`, and `//health` is not `/health`. What cannot be sent bare
 * is decoded, once.
 */
function comparedPath(rawPath: string): string {
  return percentDecode(rawPath.replace(NEEDLESS, '%25')).replace(/\/(?=\/)/g, `/${INNER_SLASH}`);
}

/** The readings of a path that must all match to open it. */
export function openingReadings(rawPath: string): readonly string[] {
  return [...pathReadings(rawPath), comparedPath(rawPath)];
}
