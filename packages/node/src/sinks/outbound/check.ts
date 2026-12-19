import {
  classifyHost,
  detectSsrf,
  type OutboundTarget,
  SINK_RULES,
  type SinkMatch,
} from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import type { RequestContext } from '../../context/context.ts';
import { checkSinkIn } from '../check.ts';
import { outboundOf } from './steered.ts';

const HOOK = 'net.connect';

/**
 * True when the match is the application calling itself: the value is the
 * `Host` header, which names this server in every request, and the
 * connection goes to the port the request came in on, on this machine. A
 * forged `Host` that points at another service does not pass: its port or
 * its address is not this server's.
 */
function isSelfCall(context: RequestContext, target: OutboundTarget, match: SinkMatch): boolean {
  const { source, key } = match.candidate;
  const local = context.local;
  if (source !== 'header' || key !== 'host' || !local || local.port !== target.port) return false;
  const address = target.address ?? target.host;
  return address === local.address || classifyHost(address) === 'loopback';
}

function detect(context: RequestContext, target: OutboundTarget): SinkMatch | undefined {
  const direct = detectSsrf(target, candidatesOf(context));
  if (direct) return isSelfCall(context, target, direct) ? undefined : direct;
  const redirected = detectSsrf(target, outboundOf(context).redirects);
  return redirected && { ...redirected, reason: `${redirected.reason} through a redirect` };
}

function keyOf(target: OutboundTarget, address = target.address): string {
  return `${target.host}|${address ?? ''}|${target.port ?? ''}`;
}

/**
 * Checks one outbound connection, or one request about to be written to a
 * connection that is already open. `target.address` is the address really
 * dialled. Returns the error to fail the connection with, else undefined.
 * The same host and address are examined once per request; `alsoCovers`
 * lists the other addresses of the same DNS answer, which this check
 * settles too.
 */
export function checkOutbound(
  context: RequestContext | undefined,
  target: OutboundTarget,
  alsoCovers: readonly string[] = [],
): Error | undefined {
  if (context?.outbound?.checked.has(keyOf(target))) return undefined;
  return checkSinkIn(context, {
    hook: HOOK,
    counted: true,
    what: 'an outbound connection was made (net.connect)',
    detect(current) {
      const checked = outboundOf(current).checked;
      for (const address of [target.address, ...alsoCovers]) checked.add(keyOf(target, address));
      const match = detect(current, target);
      return match && { rule: SINK_RULES.ssrf, match };
    },
  });
}
