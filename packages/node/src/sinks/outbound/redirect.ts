import type { RequestContext } from '../../context/context.ts';
import { noteSteered, steeredBy } from './steered.ts';

export interface Reply {
  /** Host and port the request was sent to. */
  host: string;
  port: number | undefined;
  status: number | undefined;
  location: string | undefined;
  /** What a relative `Location` is relative to. */
  base: string;
}

/**
 * Records where a response sends the client next, when the request chose
 * the host that answered. The new host then counts as chosen by the request
 * too, so each hop of a redirect chain is checked like the first URL, and
 * connections the application makes to its own services stay out of it.
 */
export function noteRedirect(context: RequestContext | undefined, reply: Reply): void {
  const { status, location } = reply;
  if (!context || !location || !status || status < 300 || status > 399) return;
  const source = steeredBy(context, reply.host, reply.port);
  if (!source || !URL.canParse(location, reply.base)) return;
  const next = new URL(location, reply.base);
  if (!next.hostname) return;
  // Kept as an origin, so that the port of the next hop is part of it.
  const text = next.origin === 'null' ? next.host : next.origin;
  noteSteered(context, 'redirects', { ...source, text });
}
