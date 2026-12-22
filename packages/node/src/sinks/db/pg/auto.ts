import { markHook } from '../../../runtime/hooks.ts';
import { type Proto, patchMethod } from '../classes.ts';
import { addCopy, seeCopy } from '../copies/count.ts';
import { driverCopies } from '../copies/find.ts';
import { loadDriver } from '../resolve.ts';
import { wrapConnect, wrapQuery } from './patch.ts';
import { wrapClientConnect } from './settings.ts';

const HOOK = 'pg';

interface Pg {
  Client?: { prototype: Proto };
  Pool?: { prototype: Proto };
  native?: Pg | null;
}

function hookCopy(pg: Pg, dir: string): void {
  const seen = () => seeCopy(HOOK, dir);
  patchMethod(pg.Client?.prototype, 'query', (m) => wrapQuery(m, HOOK, seen));
  patchMethod(pg.Client?.prototype, 'connect', wrapClientConnect);
  patchMethod(pg.Pool?.prototype, 'query', (m) => wrapQuery(m, HOOK, seen));
  patchMethod(pg.Pool?.prototype, 'connect', (m) => wrapConnect(m, () => {}));
  hookNative(pg, dir);
}

/**
 * `pg.native` loads `pg-native` the first time it is read. Its client is
 * hooked at that moment, so an application that never uses it loads nothing.
 */
function hookNative(pg: Pg, dir: string): void {
  const getter = Object.getOwnPropertyDescriptor(pg, 'native');
  if (!getter?.get || !getter.configurable) return;
  Object.defineProperty(pg, 'native', {
    ...getter,
    get() {
      const native = getter.get?.call(pg) as Pg | null;
      if (native) hookCopy(native, dir);
      return native;
    },
  });
}

/**
 * Hooks every copy of the `pg` driver the application at `root` has on
 * disk, by patching `Client.prototype.query`, `Pool.prototype.query` and
 * `Pool.prototype.connect`. When `pg` is not there (not installed, or
 * bundled into the app), the hook is recorded as "not on disk".
 */
export function hookPg(root: string): void {
  const copies = driverCopies(root, 'pg', '@prisma/adapter-pg').flatMap((dir) => {
    const pg = loadDriver<Pg>(root, dir);
    return pg ? [{ pg, dir }] : [];
  });
  if (!copies.length) {
    markHook(HOOK, 'not-on-disk');
    return;
  }
  markHook(HOOK, 'installed');
  for (const { pg, dir } of copies) {
    hookCopy(pg, dir);
    addCopy(HOOK, dir);
  }
}
