import { type Candidate, namedBy } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import type { RequestContext } from '../../context/context.ts';

type Outbound = NonNullable<RequestContext['outbound']>;

/** What is remembered about the outbound connections of one request. */
export function outboundOf(context: RequestContext): Outbound {
  context.outbound ??= { checked: new Set(), redirects: [], resolved: [] };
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
