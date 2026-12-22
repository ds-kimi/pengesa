import {
  blockedError,
  compileOutboundAllow,
  ENGINE_RULES,
  type OutboundAllow,
} from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { isQuiet } from '../../detectors/quiet.ts';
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
): Error | undefined {
  const runtime = getRuntime();
  const list = runtime?.config.outboundAllow;
  if (!runtime || !list || runtime.config.mode === 'off') return undefined;
  // The sinks of the configuration are the developer's choice, listed or not.
  if (isQuiet() || allowOf(list)(host, port)) return undefined;
  if (!context) {
    countNoContext();
    return undefined;
  }
  const checked = outboundOf(context).checked;
  const key = `allow|${host}|${port ?? ''}`;
  if (checked.has(key)) return checked.get(key);
  const where = port === undefined ? host : `${host}:${port}`;
  const finding = reportSinkMatch(runtime, context, ENGINE_RULES.outboundDeny, {
    reason: `connection to ${where}, which is not on outbound.allow (net.connect)`,
  });
  const blocked = finding && blockedError(finding.ruleId, finding.reason);
  checked.set(key, blocked);
  return blocked;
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
    return inspect(context, host, port);
  } catch (error) {
    getRuntime()?.onError(error);
    return undefined;
  }
}
