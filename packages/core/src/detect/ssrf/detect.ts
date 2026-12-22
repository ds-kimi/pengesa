import { formatIp } from '../../ip/format.ts';
import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';
import { classifyHost } from './classify.ts';
import { addressOf, asciiHost } from './host.ts';
import { namedIn, targetOf } from './target.ts';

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

/** One spelling for a host: its address in canonical form, or its name. */
function canonical(host: string): string {
  const ip = addressOf(host);
  return ip ? formatIp(ip) : asciiHost(host.trim()).replace(/\.$/, '');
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

// Headers that say who the client is, written by proxies and by frameworks
// (Next adds `x-forwarded-for` to every request). They hold an address and
// no application dials it. Counting them would make a request from this
// machine, or through a proxy on it, claim every connection to loopback,
// the application's own database included.
const PEER_HEADERS = new Set([
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-port',
  'x-forwarded-proto',
  'x-real-ip',
  'x-client-ip',
  'x-cluster-client-ip',
  'cf-connecting-ip',
  'true-client-ip',
  'fastly-client-ip',
  'fly-client-ip',
]);

/**
 * The first candidate that names `host`, as a URL or as a bare host, in any
 * spelling of an address. A value that says which port it means
 * (`http://10.0.0.5:8080/`, or the `Host` header of the request itself)
 * names that port only: it has no say in a connection to another one, such
 * as the application's database on the same machine. Used on its own to
 * follow a redirect: the host a request value led to is as much the
 * client's choice as the value itself. Headers that only describe the client
 * are never taken to name a host.
 */
export function namedBy(
  host: string,
  candidates: readonly Candidate[],
  port?: number,
): Candidate | undefined {
  const wanted = canonical(host);
  return candidates.find((candidate) => {
    if (candidate.source === 'header' && PEER_HEADERS.has(candidate.key)) return false;
    const named = namedIn(candidate.text);
    if (!named || canonical(named.host) !== wanted) return false;
    return port === undefined || named.port === undefined || named.port === port;
  });
}
