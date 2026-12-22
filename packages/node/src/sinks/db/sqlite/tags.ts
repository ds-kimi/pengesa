import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSql } from '../../sql.ts';
import { type Proto, patchMethod } from '../classes.ts';

const RUNS = ['run', 'get', 'all', 'iterate'];

/** Checks a tagged query: `store.all` followed by a template, its values bound by Node. */
function wrapTag(original: AnyMethod, hook: string): AnyMethod {
  return standIn(function tagged(this: unknown, ...args: unknown[]) {
    const [strings, ...values] = args;
    if (Array.isArray(strings)) {
      const blocked = checkSql(strings.join('?'), hook, { dialect: 'sqlite' }, values);
      if (blocked) throw blocked;
    }
    return original.apply(this, args);
  }, original);
}

/**
 * Wraps `createTagStore()` of `node:sqlite`, whose queries are compiled in
 * the native part and pass no `prepare`: the tenant check and the
 * application's detectors would not see them. The class is only reachable
 * from a store.
 */
export function wrapTagStore(original: AnyMethod, hook: string): AnyMethod {
  return standIn(function createTagStore(this: unknown, ...args: unknown[]) {
    const store = original.apply(this, args);
    const proto = Object.getPrototypeOf(store) as Proto;
    for (const method of RUNS) patchMethod(proto, method, (m) => wrapTag(m, hook));
    return store;
  }, original);
}
