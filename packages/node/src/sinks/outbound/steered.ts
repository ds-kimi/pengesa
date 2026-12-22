import { type Candidate, namedBy, type OutboundTarget } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import type { RequestContext } from '../../context/context.ts';
import { passedFor } from '../memory/passed.ts';

type Outbound = NonNullable<RequestContext['outbound']>;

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
  const outbound = outboundOf(context);
  const key = keyOf(target);
  if (outbound.checked.has(key)) return { refused: outbound.checked.get(key) };
  outbound.passed = passedFor(outbound.passed, candidatesOf(context));
  return outbound.passed.keys.has(key) ? { refused: undefined } : undefined;
}
