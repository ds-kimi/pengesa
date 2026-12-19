import type { Proto } from '../classes.ts';
import { loadDriver } from '../resolve.ts';
import { patchClass } from './classes.ts';

const HOOK = 'node:sqlite';

/**
 * First major in which loading `node:sqlite` prints nothing. Before it the
 * module is experimental and Node writes a warning to stderr when it is
 * loaded: doing that in every application, most of which never open a
 * database with it, is not acceptable, so there `guard()` is the way.
 */
const SILENT_SINCE = 26;

/**
 * Hooks the SQLite built into Node. No record is made where it is left
 * alone: a hook that was never tried is not "not on disk".
 */
export function hookNodeSqlite(root: string): void {
  if (Number(process.versions.node.split('.')[0]) < SILENT_SINCE) return;
  const builtin = loadDriver<{ DatabaseSync?: { prototype?: Proto } }>(root, 'node:sqlite');
  if (builtin?.DatabaseSync?.prototype) patchClass(builtin.DatabaseSync.prototype, HOOK);
}
