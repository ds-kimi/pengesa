import {
  type Candidate,
  classifyHost,
  detectSsrf,
  namedBy,
  type OutboundTarget,
  SINK_RULES,
  type SinkMatch,
} from '@pengesa/core';
import type { RequestContext } from '../../context/context.ts';
import { isQuiet } from '../../detectors/quiet.ts';
import { checkSinkIn } from '../check.ts';
import { keyOf, lookUp, outboundOf } from './steered.ts';

const HOOK = 'net.connect';

// Headers in which a browser or a proxy names the site it is talking to.
const SITE_HEADERS = new Set(['host', 'x-forwarded-host', 'origin', 'referer']);

/** True for the address of this server, or one that only this machine answers. */
export function isHere({ local }: RequestContext, address: string): boolean {
  return address === local?.address || classifyHost(address) === 'loopback';
}

/**
 * True when the connection is the application calling itself: it goes to
 * the port the request came in on, on this machine, and the only values
 * that name it are the headers that name this site in every request. A
 * forged `Host` that points at another service does not pass, since its
 * port or its address is not this server's; neither does a URL in the query
 * or the body that points back here.
 */
function isSelfCall(
  context: RequestContext,
  target: OutboundTarget,
  candidates: readonly Candidate[],
): boolean {
  const local = context.local;
  if (!local || local.port === undefined || local.port !== target.port) return false;
  if (!isHere(context, target.address ?? target.host)) return false;
  const others = candidates.filter(
    (candidate) => candidate.source !== 'header' || !SITE_HEADERS.has(candidate.key),
  );
  return namedBy(target.host, others, target.port) === undefined;
}

function detect(
  context: RequestContext,
  target: OutboundTarget,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  const direct = detectSsrf(target, candidates);
  if (direct) return isSelfCall(context, target, candidates) ? undefined : direct;
  const { redirects, resolved } = outboundOf(context);
  const redirected = detectSsrf(target, redirects);
  if (redirected)
    return { ...redirected, reason: `${redirected.reason} through a redirect or a DNS record` };
  const dialled = detectSsrf(target, resolved);
  return dialled && { ...dialled, reason: `${dialled.reason}, resolved by the application` };
}

/**
 * Checks one outbound connection, or one request about to be written to a
 * connection that is already open. `target.address` is the address really
 * dialled. Returns the error to fail the connection with, else undefined.
 * The same host and address are examined once for the values the request
 * has so far; `alsoCovers` lists the other addresses of the same DNS answer,
 * which this check settles too. A refused one is refused again without a second report, so
 * a client that retries does not get through.
 */
export function checkOutbound(
  context: RequestContext | undefined,
  target: OutboundTarget,
  alsoCovers: readonly string[] = [],
): Error | undefined {
  // An event on its way out: a client that names the host of the webhook would silence the alert.
  if (isQuiet()) return undefined;
  const seen = context && lookUp(context, target);
  if (seen) return seen.refused;
  let decided = false;
  const blocked = checkSinkIn(context, {
    hook: HOOK,
    counted: true,
    what: 'an outbound connection was made (net.connect)',
    argument: { text: target.host, how: 'host' },
    detect(current, candidates) {
      const match = detect(current, target, candidates);
      decided = match !== undefined;
      return match && { rule: SINK_RULES.ssrf, match };
    },
  });
  if (!context) return blocked;
  const { checked, passed } = outboundOf(context);
  for (const address of [target.address, ...alsoCovers]) {
    if (decided || blocked) checked.set(keyOf(target, address), blocked);
    else passed?.keys.add(keyOf(target, address));
  }
  return blocked;
}
