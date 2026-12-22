import { markHook } from '../../../runtime/hooks.ts';
import { NO_VALUES } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { addHook, checkSqlOn, type Proto, patchMethod } from '../classes.ts';
import { loadCopies } from '../copies/load.ts';
import { watchStatement } from './statement.ts';
import { wrapTagStore } from './tags.ts';

const HOOK = 'better-sqlite3';
const GUARD = 'guard:sqlite';

// What each method puts in front of its first argument. `pragma` prepares
// `PRAGMA <argument>` inside the native part, where no patch of `prepare`
// can see it.
const PREFIXES: Readonly<Record<string, string>> = { prepare: '', exec: '', pragma: 'PRAGMA ' };

/**
 * Wraps a method that compiles SQL. The check is made when a statement is
 * compiled, not each time it runs: its text cannot change afterwards, and
 * bound values never become SQL. The API is synchronous, so a block is
 * thrown. Only `exec` runs at once, with no values; a prepared statement's
 * values come later, and only the application's detectors see them.
 */
function wrapCompile(original: AnyMethod, prefix: string, method: string): AnyMethod {
  return standIn(function compile(this: unknown, ...args: unknown[]) {
    const source = args[0];
    if (typeof source !== 'string') return original.apply(this, args);
    const later = method === 'prepare';
    const values = method === 'exec' ? NO_VALUES : undefined;
    const blocked = checkSqlOn(this, prefix + source, { dialect: 'sqlite' }, values, later);
    if (blocked) throw blocked;
    const made = original.apply(this, args);
    if (later) watchStatement(made, this);
    return made;
  }, original);
}

/** Checks the SQL every object of the class `proto` compiles; `hook` names it in reports. */
export function patchClass(proto: Proto | undefined, hook: string): void {
  if (!proto) return;
  for (const [method, prefix] of Object.entries(PREFIXES)) {
    patchMethod(proto, method, (m) => wrapCompile(m, prefix, method));
  }
  patchMethod(proto, 'createTagStore', (m) => wrapTagStore(m, hook));
  addHook(proto, hook);
}

/** Hooks every `better-sqlite3` the application at `root` can load. */
export function hookSqlite(root: string): void {
  type Class = { prototype?: Proto };
  const copies = loadCopies<Class>(root, 'better-sqlite3', '@prisma/adapter-better-sqlite3');
  if (!copies.some((one) => one.prototype)) markHook(HOOK, 'not-on-disk');
  for (const { prototype } of copies) patchClass(prototype, HOOK);
}

/**
 * True for a synchronous SQLite database: `better-sqlite3`, and anything
 * with the same `prepare` and `exec`, such as `node:sqlite`.
 */
export function isSqlite(db: object): boolean {
  const { prepare, exec, query } = db as Record<string, unknown>;
  return typeof prepare === 'function' && typeof exec === 'function' && query === undefined;
}

/** `guard()` for SQLite: patches the class of the database it is given. */
export function guardSqlite(db: object): void {
  patchClass(Object.getPrototypeOf(db) as Proto, GUARD);
}
