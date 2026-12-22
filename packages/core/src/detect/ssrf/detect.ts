import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';
import { classifyHost } from './classify.ts';
import { addressOf } from './host.ts';
import { namedBy } from './named.ts';
import { targetOf } from './target.ts';

// Schemes that reach something other than a web server through a URL
// fetcher: local files, raw TCP payloads, directory services.
const SCHEMES = new Set([
  'file',
  'gopher',
  'dict',
  'ftp',
  'tftp',
  'ldap',
  'ldaps',
  'jar',
  'netdoc',
]);

const METADATA = 'metadata service address';

/**
 * Says whether a string is a URL that leads inside the network, and why.
 * Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeSsrf(value: string): string | undefined {
  const target = targetOf(value);
  // Without a scheme only the metadata address is told apart: a field that
  // holds `localhost` or `10.0.0.5` is everyday configuration.
  if (!target) return addressOf(value) && classifyHost(value) === 'metadata' ? METADATA : undefined;
  if (SCHEMES.has(target.scheme)) return `URL with the ${target.scheme}: scheme`;
  const kind = classifyHost(target.host);
  return kind === 'public' ? undefined : `URL to a ${kind} host`;
}

export interface OutboundTarget {
  /** Host name the application asked for. */
  host: string;
  /** Address being dialled, when the caller knows it (connect level). */
  address?: string | undefined;
  /** Port being dialled, when the caller knows it. */
  port?: number | undefined;
}

/**
 * Looks for a request value that named the host of an outbound connection
 * to somewhere not public. The class comes from the dialled address when it
 * is given, which is what defeats a public name that resolves to a private
 * address; the request value is matched against the host name.
 */
export function detectSsrf(
  target: OutboundTarget,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  const kind = classifyHost(target.address ?? target.host);
  if (kind === 'public') return undefined;
  const candidate = namedBy(target.host, candidates, target.port);
  return candidate && { reason: `request value names a ${kind} host`, candidate };
}
