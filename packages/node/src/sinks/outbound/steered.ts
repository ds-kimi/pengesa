import { type Candidate, namedBy, type OutboundTarget } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import type { RequestContext } from '../../context/context.ts';
import { refusedUser } from '../../user/deny.ts';
import { passedFor } from '../memory/passed.ts';

type Outbound = NonNullable<RequestContext['outbound']>;

/**
 * Hosts and addresses remembered per request. The servers of an attacker
 * decide how many there are, so it is far more than they get to with the few
 * connections an application makes for one request.
 */
const MAX_LED_TO = 4_096;

/** Remembers a host or an address the request led to, so that a connection there counts as its choice. */
export function noteSteered(
  context: RequestContext,
  list: 'redirects' | 'resolved',
  next: Candidate,
): void {
  const outbound = outboundOf(context);
  const known = outbound[list];
  if (known.length >= MAX_LED_TO || known.some(({ text }) => text === next.text)) return;
  known.push(next);
  // A host that was let through before the request had a say in it has to
  // be looked at again.
  delete outbound.passed;
}

/** What is remembered about the outbound connections of one request. */
export function outboundOf(context: RequestContext): Outbound {
  context.outbound ??= { checked: new Map(), redirects: [], resolved: [] };
  return context.outbound;
}

/**
 * The request value that chose `host`: one that names it, or one that named
 * a host whose response redirected to it. Undefined when the request had no
 * say in where this connection goes, which is every connection the
 * application makes to its own services.
 */
export function steeredBy(
  context: RequestContext,
  host: string,
  port?: number,
): Candidate | undefined {
  const redirects = outboundOf(context).redirects;
  return namedBy(host, candidatesOf(context), port) ?? namedBy(host, redirects, port);
}

export function keyOf(
  target: OutboundTarget,
  address: string | undefined = target.address,
): string {
  return `${target.host}|${address ?? ''}|${target.port ?? ''}`;
}

/** What is known about a connection already looked at, or undefined when it has to be. */
export function lookUp(
  context: RequestContext,
  target: OutboundTarget,
): { refused: Error | undefined } | undefined {
  // The user first, who may have been named since the last call.
  const refused = refusedUser(context);
  if (refused) return { refused };
  const outbound = outboundOf(context);
  const key = keyOf(target);
  if (outbound.checked.has(key)) return { refused: outbound.checked.get(key) };
  outbound.passed = passedFor(outbound.passed, candidatesOf(context));
  return outbound.passed.keys.has(key) ? { refused: undefined } : undefined;
}
