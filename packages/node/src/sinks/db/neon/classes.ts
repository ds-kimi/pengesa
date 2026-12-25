import { markHook } from '../../../runtime/hooks.ts';
import { type AnyMethod, isPatched, standIn } from '../../patched.ts';
import { addHook, type Proto, patchMethod } from '../classes.ts';
import { wrapConnect, wrapQuery } from '../pg/patch.ts';
import { wrapClientConnect } from '../pg/settings.ts';
import { loadFile, resolveDriver } from '../resolve.ts';
import { verdictOf, wrapSettle } from './promise.ts';

const HOOK = '@neondatabase/serverless';
const GUARD = 'guard:neon';
const SETTLE = ['then', 'catch', 'finally'];

type Class = { prototype?: Proto } | undefined;

interface Neon {
  Client?: Class;
  Pool?: Class;
  NeonQueryPromise?: Class;
}

function patchHttp(proto: Proto | undefined, hook: string): boolean {
  if (typeof proto?.then !== 'function') return false;
  for (const method of SETTLE) patchMethod(proto, method, (m) => wrapSettle(m, method));
  addHook(proto, hook);
  return true;
}

/**
 * Hooks `@neondatabase/serverless` in the application at `root`, both of
 * its builds: `Pool` and `Client` (a copy of `pg` inside the package,
 * checked as `pg` is) and the query promise of `neon()`, sent over HTTP.
 */
export function hookNeon(root: string): void {
  const entry = resolveDriver(root, HOOK);
  let patched = false;
  for (const file of entry ? [entry, entry.replace(/\.js$/, '.mjs')] : []) {
    const neon = loadFile<Neon>(root, file);
    patchMethod(neon?.Client?.prototype, 'query', (m) => wrapQuery(m, HOOK));
    patchMethod(neon?.Client?.prototype, 'connect', wrapClientConnect);
    patchMethod(neon?.Pool?.prototype, 'query', (m) => wrapQuery(m, HOOK));
    patchMethod(neon?.Pool?.prototype, 'connect', (m) => wrapConnect(m, () => {}));
    patched = patchHttp(neon?.NeonQueryPromise?.prototype, HOOK) || patched;
  }
  if (patched) markHook(HOOK, 'installed');
  else markHook(HOOK, 'not-on-disk');
}

/** True for the `sql` function of `neon()`; postgres.js's has `begin`. */
export function isNeonHttp(db: object): boolean {
  const { query, transaction, begin } = db as Record<string, unknown>;
  return (
    typeof db === 'function' &&
    typeof query === 'function' &&
    typeof transaction === 'function' &&
    begin === undefined
  );
}

/**
 * `transaction` sends its queries together and awaits none of them, so they
 * are checked here. It is a function of each `sql` and not of a class: only
 * `guard()` can reach it.
 */
function wrapTransaction(sql: object, original: AnyMethod): AnyMethod {
  return standIn(async function transaction(this: unknown, given: unknown, ...rest: unknown[]) {
    const queries = typeof given === 'function' ? given(sql) : given;
    for (const query of Array.isArray(queries) ? queries : []) {
      const blocked = verdictOf(query);
      if (blocked) throw blocked;
    }
    return original.call(this, queries, ...rest);
  }, original);
}

/**
 * `guard()` for the `sql` function of `neon()`: its queries are promises of
 * one class, reached by building one that is never awaited.
 */
export function guardNeonHttp(db: object): void {
  const sql = db as { query: (text: string) => object; transaction: AnyMethod };
  patchHttp(Object.getPrototypeOf(sql.query('SELECT 1')) as Proto, GUARD);
  if (!isPatched(sql.transaction)) sql.transaction = wrapTransaction(sql, sql.transaction);
}
