import { dirname, join } from 'node:path';
import { markHook } from '../../../runtime/hooks.ts';
import { templateValues } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { keepCallback } from '../callbacks.ts';
import { addHook, checkSqlOn, type Proto, patchMethod } from '../classes.ts';
import { loadFile, resolveDriver } from '../resolve.ts';
import { queryText } from './text.ts';

const HOOK = 'postgres';
const GUARD = 'guard:postgres';

// The backslash setting of the server is not read from this driver, so a
// query that holds a backslash is read both ways.
const postgresOptions = { dialect: 'postgres' } as const;

interface Query {
  executed?: boolean;
  args?: unknown;
  reject?: (error: Error) => void;
  /** The queries of `sql.batch([...])`, sent without starting each. */
  parts?: Query[];
  forEachFn?: unknown;
  cursorFn?: unknown;
}

/** Checks a query, or every query of a batch. */
function checkQuery(query: Query): Error | undefined {
  for (const part of query.parts ?? [query]) {
    const text = queryText(part);
    const blocked =
      text === undefined
        ? undefined
        : checkSqlOn(query, text, postgresOptions, templateValues(part.args));
    if (blocked) return blocked;
  }
  return undefined;
}

/**
 * Wraps `Query.prototype.handle`, the one place every postgres.js query
 * starts from: tagged templates, `unsafe`, transactions and reserved
 * connections. A blocked query is marked executed and rejected, so nothing
 * is sent and the caller sees the error where it awaits the query.
 */
function wrapHandle(original: AnyMethod): AnyMethod {
  return standIn(function handle(this: Query, ...args: unknown[]) {
    if (this.executed || typeof this.reject !== 'function') return original.apply(this, args);
    const blocked = checkQuery(this);
    // Called for each batch of rows, while the driver reads its socket.
    if (this.forEachFn) this.forEachFn = keepCallback(this.forEachFn);
    if (this.cursorFn) this.cursorFn = keepCallback(this.cursorFn);
    if (!blocked) return original.apply(this, args);
    this.executed = true;
    this.reject(blocked);
    return undefined;
  }, original);
}

function patchClass(proto: Proto | undefined, hook: string): boolean {
  if (typeof proto?.handle !== 'function') return false;
  patchMethod(proto, 'handle', wrapHandle);
  addHook(proto, hook);
  return true;
}

/**
 * Hooks the postgres.js installed in the application at `root`. The query
 * class is not exported, so its file is loaded by path. Version 3 ships two
 * builds, one per module system, and an application may load either: both
 * are patched.
 */
export function hookPostgres(root: string): void {
  const entry = resolveDriver(root, 'postgres');
  const base = dirname(entry ?? '').replace(/[\\/](?:cjs[\\/])?src$/, '');
  let patched = false;
  for (const folder of entry ? ['src', join('cjs', 'src')] : []) {
    const loaded = loadFile<{ Query?: { prototype: Proto } }>(root, join(base, folder, 'query.js'));
    patched = patchClass(loaded?.Query?.prototype, HOOK) || patched;
  }
  if (!patched) markHook(HOOK, 'not-on-disk');
}

/** True for the `sql` function postgres.js returns. */
export function isPostgres(db: object): boolean {
  return typeof db === 'function' && typeof (db as { unsafe?: unknown }).unsafe === 'function';
}

/**
 * `guard()` for postgres.js: `guard(postgres(url))`. The class of its
 * queries is read from a query that is never run, then patched.
 */
export function guardPostgres(db: object): void {
  const probe = (db as unknown as { unsafe: (text: string) => object }).unsafe('select 1');
  if (!patchClass(Object.getPrototypeOf(probe) as Proto, GUARD)) {
    throw new Error('guard(): this version of postgres.js is not supported');
  }
}
