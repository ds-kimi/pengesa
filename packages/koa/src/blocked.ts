import { isBlockedError } from '@pengesa/core';
import { createContext, respondBlocked } from '@pengesa/node/internal';
import type { KoaContext } from './shapes.ts';

function ruleIdOf(error: unknown): string | undefined {
  const found = error as { ruleId?: unknown; cause?: { ruleId?: unknown } } | null;
  const id = found?.ruleId ?? found?.cause?.ruleId;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Handles the error a sink throws in block mode. Returns false for any other
 * error, which the caller rethrows to Koa. The sink has usually answered 403
 * already; without this Koa would log the block as a crash and try to write
 * a 500 over it.
 */
export function settleBlocked(ctx: KoaContext, error: unknown): boolean {
  if (!isBlockedError(error)) return false;
  // Part of the page went out before the block: a 403 cannot follow it.
  if (ctx.res.headersSent && !ctx.res.writableEnded) return false;
  ctx.respond = false;
  if (!ctx.res.writableEnded)
    respondBlocked(createContext(ctx.req, ctx.res), { ruleId: ruleIdOf(error) });
  return true;
}
