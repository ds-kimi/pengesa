import { AsyncLocalStorage } from 'node:async_hooks';
import { count } from '@pengesa/core';
import { currentContext, type RequestContext } from '../context/context.ts';
import { getRuntime, state } from '../runtime/runtime.ts';
import { idText, keepIdentity, sayUnusable } from '../user/identity.ts';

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
 * request it does nothing. An id that is not a non-empty string or number
 * changes nothing either, and is reported once.
 */
export function setTenant(id: string | number | bigint): void {
  const context = currentContext();
  const runtime = getRuntime();
  if (!context || !runtime || runtime.config.mode === 'off') return;
  const tenant = idText(id);
  if (tenant === undefined) {
    sayUnusable(runtime, 'setTenant', id);
    return;
  }
  keepIdentity(context, { tenant });
  count(state(), 'tenant.named');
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
