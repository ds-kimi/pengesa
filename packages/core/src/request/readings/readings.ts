import { percentDecodeDeep } from '../../decode/percent.ts';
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

/** What was read last: each limit, `allow` and `restrict` ask in turn for the path of one request. */
let last: { path: string; readings: readonly string[] } = { path: '/', readings: ['/'] };

/** The readings of a path as it is written. */
function readingsOf(rawPath: string): readonly string[] {
  if (rawPath === last.path) return last.readings;
  const path = canonicalPath(rawPath);
  let readings = [path];
  if (/[%\\;]|\/\.\.?(?:\/|$)/.test(rawPath)) {
    const cut = rawPath.split(';', 1)[0] as string;
    const literal = [rawPath, cut, urlPath(rawPath)].map(literalPath);
    // Resolved as well, for a proxy that resolves `..` in front of such a router.
    readings = [path, canonicalPath(cut), ...literal, ...literal.map(canonicalPath)];
  }
  last = { path: rawPath, readings: withPage(readings) };
  return last.readings;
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
  // One star, not each of a row: a client sends thousands, and a call for each ends in an error.
  if (/^\/\*./.test(rawPath)) return [rawPath, ...readingsOf(`/${rawPath.slice(2)}`)];
  return readingsOf(rawPath);
}
