import {
  classifyHost,
  detectSsrf,
  namedBy,
  type OutboundTarget,
  SINK_RULES,
  type SinkMatch,
} from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import type { RequestContext } from '../../context/context.ts';
import { checkSinkIn } from '../check.ts';
import { outboundOf } from './steered.ts';

const HOOK = 'net.connect';

// Headers in which a browser or a proxy names the site it is talking to.
const SITE_HEADERS = new Set(['host', 'x-forwarded-host', 'origin', 'referer']);

/**
 * True when the connection is the application calling itself: it goes to
 * the port the request came in on, on this machine, and the only values
 * that name it are the headers that name this site in every request. A
 * forged `Host` that points at another service does not pass, since its
 * port or its address is not this server's; neither does a URL in the query
 * or the body that points back here.
 */
function isSelfCall(context: RequestContext, target: OutboundTarget): boolean {
  const local = context.local;
  if (!local || local.port === undefined || local.port !== target.port) return false;
  const address = target.address ?? target.host;
  if (address !== local.address && classifyHost(address) !== 'loopback') return false;
  const others = candidatesOf(context).filter(
    (candidate) => candidate.source !== 'header' || !SITE_HEADERS.has(candidate.key),
  );
  return namedBy(target.host, others, target.port) === undefined;
}

function detect(context: RequestContext, target: OutboundTarget): SinkMatch | undefined {
  const direct = detectSsrf(target, candidatesOf(context));
  if (direct) return isSelfCall(context, target) ? undefined : direct;
  const { redirects, resolved } = outboundOf(context);
  const redirected = detectSsrf(target, redirects);
  if (redirected) return { ...redirected, reason: `${redirected.reason} through a redirect` };
  const dialled = detectSsrf(target, resolved);
  return dialled && { ...dialled, reason: `${dialled.reason}, resolved by the application` };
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
 * settles too. A refused one is refused again without a second report, so
 * a client that retries does not get through.
 */
export function checkOutbound(
  context: RequestContext | undefined,
  target: OutboundTarget,
  alsoCovers: readonly string[] = [],
): Error | undefined {
  const key = keyOf(target);
  const known = context?.outbound?.checked;
  if (known?.has(key)) return known.get(key);
  const covered = [target.address, ...alsoCovers].map((address) => keyOf(target, address));
  const blocked = checkSinkIn(context, {
    hook: HOOK,
    counted: true,
    what: 'an outbound connection was made (net.connect)',
    detect(current) {
      const match = detect(current, target);
      return match && { rule: SINK_RULES.ssrf, match };
    },
  });
  if (context) for (const each of covered) outboundOf(context).checked.set(each, blocked);
  return blocked;
}
