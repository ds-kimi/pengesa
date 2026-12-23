import { percentDecodeDeep } from '../decode/percent.ts';

/** Stands for every path, where a request holds too many to look at. No path is equal to it: they start with `/`. */
export const EVERY_PATH = '\ue001';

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

/** A segment of a pattern as `canonicalPath` spells it: `/caf%C3%A9` is `/café`. */
function plainSegment(segment: string): string {
  const plain = percentDecodeDeep(segment);
  // An encoded star is a star in the address, never a wildcard.
  return plain.includes('*') ? segment : plain;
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
  const segments = pattern
    .split('/')
    .filter(Boolean)
    .map((s) => plainSegment(s).toLowerCase());
  const deep = segments[segments.length - 1] === '**';
  if (deep) segments.pop();
  return (path: string) => {
    if (path === EVERY_PATH) return true;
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
