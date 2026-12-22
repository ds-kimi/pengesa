import { formatIp } from '../../ip/format.ts';
import type { Candidate } from '../candidates.ts';
import { addressOf, asciiHost } from './host.ts';
import { namedIn, type Target } from './target.ts';

/** One spelling for a host: its address in canonical form, or its name. */
function canonical(host: string): string {
  const ip = addressOf(host);
  return ip ? formatIp(ip) : asciiHost(host.trim()).replace(/\.$/, '');
}

/**
 * True when a value names `wanted`, or ends it: `http://example.com` followed
 * by `.evil.test` leads to `example.com.evil.test`. Only a value that starts
 * with the dot counts, or the domain of an address in a form would name every
 * host below it.
 */
function namesHost(host: string, wanted: string): boolean {
  const name = canonical(host);
  return name === wanted || (/^\..*[a-z]/.test(name) && wanted.endsWith(name));
}

const WEB_PORTS = new Set([80, 443]);

/**
 * True when a value may mean `port`. The two ports of the web count as one:
 * an application that turns `http:` into `https:` still goes where it was
 * sent. Not for a header: `Origin` and `Referer` name the site itself in
 * every request, and say its scheme.
 */
function namesPort(candidate: Candidate, named: Target, port: number | undefined): boolean {
  if (port === undefined || named.port === undefined || named.port === port) return true;
  return candidate.source !== 'header' && WEB_PORTS.has(named.port) && WEB_PORTS.has(port);
}

// A token names who issued it (`iss`), and the application fetches the keys of
// that server, often inside its own network, to verify the token.
const TOKEN_HEADER = 'authorization';

// Headers that say who the client is, written by proxies and by frameworks
// (Next adds `x-forwarded-for` to every request). They hold an address and
// no application dials it. Counting them would make a request from this
// machine, or through a proxy on it, claim every connection to loopback,
// the application's own database included.
const PEER_HEADERS = new Set([
  TOKEN_HEADER,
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
    return (
      named !== undefined && namesHost(named.host, wanted) && namesPort(candidate, named, port)
    );
  });
}
