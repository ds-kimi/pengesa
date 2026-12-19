import { createRequire } from 'node:module';
import { join } from 'node:path';
import { markHook } from '../../runtime/hooks.ts';
import { type AnyMethod, isPatched } from '../patched.ts';
import { wrapConnect, wrapQuery } from './patch.ts';
import { wrapClientConnect } from './settings.ts';

const HOOK = 'pg';

type Proto = Record<string, unknown>;

/** The prototype in the chain of `proto` that defines `method` itself. */
function ownerOf(proto: Proto | undefined, method: string): Proto | undefined {
  let current: Proto | null | undefined = proto;
  while (current && !Object.hasOwn(current, method)) {
    current = Object.getPrototypeOf(current) as Proto | null;
  }
  return current && typeof current[method] === 'function' ? current : undefined;
}

function patch(proto: Proto | undefined, method: string, wrap: (m: AnyMethod) => AnyMethod): void {
  const owner = ownerOf(proto, method);
  const current = owner?.[method] as AnyMethod | undefined;
  if (!owner || !current || isPatched(current)) return;
  owner[method] = wrap(current);
}

/**
 * Hooks the `pg` driver installed in the application at `root`, by patching
 * `Client.prototype.query`, `Pool.prototype.query` and `Pool.prototype.connect`.
 * The driver is resolved from the application, never from this package, and
 * never with a bare `require` a bundler would try to follow. When `pg` is
 * not there (not installed, or bundled into the app), the hook is recorded
 * as "not on disk".
 */
export function hookPg(root: string = process.cwd()): void {
  let pg: { Client?: { prototype: Proto }; Pool?: { prototype: Proto } };
  try {
    pg = createRequire(join(root, 'package.json'))('pg');
  } catch {
    markHook(HOOK, 'not-on-disk');
    return;
  }
  patch(pg.Client?.prototype, 'query', (m) => wrapQuery(m, HOOK));
  patch(pg.Client?.prototype, 'connect', wrapClientConnect);
  patch(pg.Pool?.prototype, 'query', (m) => wrapQuery(m, HOOK));
  patch(pg.Pool?.prototype, 'connect', (m) => wrapConnect(m, () => {}));
  markHook(HOOK, 'installed');
}
