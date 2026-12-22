import { percentDecodeDeep } from '../decode/percent.ts';

/**
 * The path a server most likely routes to: percent-decoded until stable,
 * backslashes as slashes, repeated slashes collapsed, `.` and `..` segments
 * resolved, never above the root. Allow lists and path patterns match this
 * form, so `/public/..%2fadmin` cannot pass as `/public/*`.
 */
export function canonicalPath(rawPath: string): string {
  const decoded = percentDecodeDeep(rawPath).replace(/\\/g, '/');
  const out: string[] = [];
  for (const segment of decoded.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      out.pop();
      continue;
    }
    out.push(segment);
  }
  const path = `/${out.join('/')}`;
  return decoded.endsWith('/') && path !== '/' ? `${path}/` : path;
}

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
 * Every path a router may take `rawPath` for, `canonicalPath` first. To
 * `/users/..%2F..%2Fhealth` one server answers `/health`, and Express runs
 * `/users/:id`; before version 5 Fastify ends the path at `;`. What opens a
 * path (`allow`) must match them all, what guards one (`restrict`, a rate
 * limit) any of them.
 */
export function pathReadings(rawPath: string): readonly string[] {
  const path = canonicalPath(rawPath);
  if (!/[%\\;]|\/\.\.?(?:\/|$)/.test(rawPath)) return [path];
  const cut = rawPath.split(';', 1)[0] as string;
  const literal = [rawPath, cut].map(literalPath);
  // Resolved as well, for a proxy that resolves `..` in front of such a router.
  return [...new Set([path, canonicalPath(cut), ...literal, ...literal.map(canonicalPath)])];
}

/**
 * Compiles a path pattern:
 * - `/login` matches that path exactly (a trailing slash is ignored);
 * - `*` matches one segment: `/users/*` matches `/users/42`;
 * - a final `**` matches the rest, including nothing: `/api/**` matches
 *   `/api`, `/api/` and `/api/a/b`.
 * Matching runs on `canonicalPath` and ignores case. Express routes
 * `/LOGIN` to the handler of `/login`, so a limit or a rule that told them
 * apart could be walked around; on a router that does tell them apart the
 * other spelling is a 404, and counting it costs nothing.
 */
export function compilePathPattern(pattern: string): (path: string) => boolean {
  const segments = pattern.toLowerCase().split('/').filter(Boolean);
  const deep = segments[segments.length - 1] === '**';
  if (deep) segments.pop();
  return (path: string) => {
    const parts = path.toLowerCase().split('/').filter(Boolean);
    if (deep ? parts.length < segments.length : parts.length !== segments.length) return false;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i] as string;
      if (s !== '*' && s !== parts[i]) return false;
    }
    return true;
  };
}

/** Problem with a pattern, for config validation; undefined when valid. */
export function checkPathPattern(pattern: string): string | undefined {
  if (!pattern.startsWith('/')) return 'must start with "/"';
  const segments = pattern.split('/').filter(Boolean);
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i] as string;
    if (s === '**' && i !== segments.length - 1) return '"**" is only allowed as the last segment';
    if (s !== '*' && s !== '**' && s.includes('*')) return '"*" must be a whole segment';
  }
  return undefined;
}
