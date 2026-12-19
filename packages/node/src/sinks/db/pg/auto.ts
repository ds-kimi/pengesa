import { markHook } from '../../../runtime/hooks.ts';
import { type Proto, patchMethod } from '../classes.ts';
import { loadDriver } from '../resolve.ts';
import { wrapConnect, wrapQuery } from './patch.ts';
import { wrapClientConnect } from './settings.ts';

const HOOK = 'pg';

interface Pg {
  Client?: { prototype: Proto };
  Pool?: { prototype: Proto };
}

/**
 * Hooks the `pg` driver installed in the application at `root`, by patching
 * `Client.prototype.query`, `Pool.prototype.query` and `Pool.prototype.connect`.
 * When `pg` is not there (not installed, or bundled into the app), the hook
 * is recorded as "not on disk".
 */
export function hookPg(root: string): void {
  const pg = loadDriver<Pg>(root, 'pg');
  if (!pg) {
    markHook(HOOK, 'not-on-disk');
    return;
  }
  patchMethod(pg.Client?.prototype, 'query', (m) => wrapQuery(m, HOOK));
  patchMethod(pg.Client?.prototype, 'connect', wrapClientConnect);
  patchMethod(pg.Pool?.prototype, 'query', (m) => wrapQuery(m, HOOK));
  patchMethod(pg.Pool?.prototype, 'connect', (m) => wrapConnect(m, () => {}));
  markHook(HOOK, 'installed');
}
