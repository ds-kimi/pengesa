import { readFileSync } from 'node:fs';
import nodeModule from 'node:module';
import { join } from 'node:path';
import type { Versions } from '@pengesa/rules';

/**
 * Version of `next` installed in the application at `root`, read from its
 * `package.json` on disk. Resolved with `createRequire` because a literal
 * `require('next/package.json')` would be bundled by Next itself and could
 * point at a copy that is not the one serving requests. Not imported by
 * name: webpack replaces such a call with `undefined`.
 */
function installedNext(root: string): string | undefined {
  try {
    const require = nodeModule.createRequire(join(root, 'package.json'));
    const manifest = JSON.parse(readFileSync(require.resolve('next/package.json'), 'utf8')) as {
      version?: unknown;
    };
    return typeof manifest.version === 'string' ? manifest.version : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The versions the CVE rules are chosen by. React's server runtime is
 * vendored inside `next` without its own version number, so it stays
 * unknown and its rules keep to shapes that are an attack on every version.
 */
export function installedVersions(root: string = process.cwd()): Versions {
  return { next: installedNext(root) };
}
