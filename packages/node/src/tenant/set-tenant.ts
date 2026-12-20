import { AsyncLocalStorage } from 'node:async_hooks';
import { currentContext, type RequestContext } from '../context/context.ts';
import { state } from '../runtime/runtime.ts';

const BYPASS = 'node.tenant.bypass';

/** The one store that marks code run by `withoutTenant`, shared by every copy. */
function bypassStore(): AsyncLocalStorage<true> {
  const slots = state().slots;
  let store = slots.get(BYPASS) as AsyncLocalStorage<true> | undefined;
  if (!store) {
    store = new AsyncLocalStorage<true>();
    slots.set(BYPASS, store);
  }
  return store;
}

/**
 * Names the tenant of the request being served (Node only). From here on,
 * with `tenant` in the config, each query on a checked table must filter
 * the tenant column on this id, under the rule `tenant.sink`. Outside a
 * request, or with an id that is not a non-empty string or number, it does
 * nothing.
 */
export function setTenant(id: string | number): void {
  const context = currentContext();
  if (!context || (typeof id !== 'string' && typeof id !== 'number') || id === '') return;
  context.tenant = String(id);
}

/**
 * Runs `fn` with no tenant check, for queries that span tenants on
 * purpose: an admin page, a cron job, a migration. Returns what `fn`
 * returns; the check stays off in everything `fn` starts. A query builder
 * that runs when awaited (postgres.js, Drizzle) must be awaited inside `fn`.
 */
export function withoutTenant<T>(fn: () => T): T {
  return bypassStore().run(true, fn);
}

/** The tenant queries made now must stay within, or undefined when none is checked. */
export function tenantOf(context: RequestContext): string | undefined {
  if (context.tenant === undefined || bypassStore().getStore()) return undefined;
  return context.tenant;
}
