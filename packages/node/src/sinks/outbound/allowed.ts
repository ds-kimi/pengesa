import {
  blockedError,
  compileOutboundAllow,
  ENGINE_RULES,
  type OutboundAllow,
} from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { countNoContext } from '../../runtime/hooks.ts';
import { getRuntime, state } from '../../runtime/runtime.ts';
import { reportSinkMatch } from '../report.ts';
import { outboundOf } from './steered.ts';

/** Hosts kept for `doctor`; enough to write the list from, bounded in memory. */
export const MAX_SEEN_HOSTS = 200;

const SEEN = 'node.outbound.seen';
const COMPILED = 'node.outbound.allow';

/** The outbound hosts seen so far, as `host:port`, for the status file. */
export function seenHosts(): Set<string> {
  const slots = state().slots;
  let seen = slots.get(SEEN) as Set<string> | undefined;
  if (!seen) {
    seen = new Set();
    slots.set(SEEN, seen);
  }
  return seen;
}

function allowOf(list: readonly string[]): OutboundAllow {
  const slots = state().slots;
  const cached = slots.get(COMPILED) as
    | { list: readonly string[]; allow: OutboundAllow }
    | undefined;
  if (cached?.list === list) return cached.allow;
  const allow = compileOutboundAllow(list);
  slots.set(COMPILED, { list, allow });
  return allow;
}

function inspect(
  context: RequestContext | undefined,
  host: string,
  port: number | undefined,
): ReturnType<typeof reportSinkMatch> {
  const runtime = getRuntime();
  const list = runtime?.config.outboundAllow;
  if (!runtime || !list || runtime.config.mode === 'off') return undefined;
  if (allowOf(list)(host, port)) return undefined;
  if (!context) {
    countNoContext();
    return undefined;
  }
  const checked = outboundOf(context).checked;
  const key = `allow|${host}|${port ?? ''}`;
  if (checked.has(key)) return undefined;
  checked.add(key);
  const where = port === undefined ? host : `${host}:${port}`;
  return reportSinkMatch(runtime, context, ENGINE_RULES.outboundDeny, {
    reason: `connection to ${where}, which is not on outbound.allow (net.connect)`,
  });
}

/**
 * Notes the host for `doctor` and checks it against `outbound.allow`.
 * Returns the error to fail the connection with, else undefined. Outside a
 * request or job nothing is refused: there is nobody to report it for.
 * An internal failure lets the connection through.
 */
export function checkAllowedHost(
  context: RequestContext | undefined,
  host: string,
  port: number | undefined,
): Error | undefined {
  try {
    const seen = seenHosts();
    if (seen.size < MAX_SEEN_HOSTS) seen.add(port === undefined ? host : `${host}:${port}`);
    const blocked = inspect(context, host, port);
    return blocked ? blockedError(blocked.ruleId, blocked.reason) : undefined;
  } catch (error) {
    getRuntime()?.onError(error);
    return undefined;
  }
}
