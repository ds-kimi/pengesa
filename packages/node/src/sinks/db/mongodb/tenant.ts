import { blockedError, type Finding } from '@pengesa/core';
import { currentContext } from '../../../context/context.ts';
import { getRuntime } from '../../../runtime/runtime.ts';
import { checkTenantFilter } from '../../../tenant/mongo.ts';
import { hooksOf } from '../classes.ts';

// A change stream and a bulk write hold no single filter to read.
const UNREAD: ReadonlySet<string> = new Set(['watch', 'bulkWrite']);

/**
 * Checks that one call on `collection` keeps to the request's tenant.
 * Returns the error to raise instead of making the call, else undefined.
 * An internal failure lets the call through.
 */
export function checkTenantOn(
  collection: unknown,
  method: string,
  filter: unknown,
): Error | undefined {
  const runtime = getRuntime();
  const context = currentContext();
  const name = (collection as { collectionName?: unknown } | null)?.collectionName;
  if (!runtime || !context || runtime.config.mode === 'off' || UNREAD.has(method)) return undefined;
  if (typeof name !== 'string') return undefined;
  let blocked: Finding | undefined;
  try {
    const hook = hooksOf(collection)[0] ?? 'mongodb';
    blocked = checkTenantFilter(runtime, context, { collection: name, method, filter, hook });
  } catch (error) {
    runtime.onError(error);
  }
  return blocked ? blockedError(blocked.ruleId, blocked.reason) : undefined;
}
