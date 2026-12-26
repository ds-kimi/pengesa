import { stripped } from '../stripped.ts';
import { addressOf, asciiHost } from './host.ts';

/** The parts of a URL the SSRF check needs. */
export interface Target {
  /** Lowercase, without `:`; empty for a scheme-relative URL (`//host`). */
  scheme: string;
  /** Lowercase, without brackets, user info or port. */
  host: string;
  /**
   * The port the URL leads to: the one written, else the one its scheme
   * implies. Undefined when neither says, as for a bare host name.
   */
  port?: number | undefined;
}

const DEFAULT_PORTS: Readonly<Record<string, number>> = { http: 80, ws: 80, https: 443, wss: 443 };

function portOf(scheme: string, written: string | undefined): number | undefined {
  return written && /^\d+$/.test(written) ? Number(written) : DEFAULT_PORTS[scheme];
}

/**
 * Where the host starts. After the schemes of the web any number of slashes
 * will do, none included: `http:10.0.0.5` and `http:///10.0.0.5` both lead
 * to 10.0.0.5. https://url.spec.whatwg.org/#special-authority-slashes-state
 */
const URL_START = /^(?:(https?|wss?|ftp):[\\/]*|([a-z][a-z0-9+.-]*):[\\/]{2}|[\\/]{2,})/i;

/**
 * Reads the scheme and host of a URL the way a browser does, so that what
 * is checked is what gets dialled: `\` counts as `/`, and everything up to
 * the last `@` of the authority is user info (`http://example.com@127.0.0.1/`
 * goes to 127.0.0.1). Undefined for text that is not an absolute URL.
 */
export function targetOf(input: string): Target | undefined {
  const url = stripped(input);
  const start = URL_START.exec(url);
  if (!start) return undefined;
  const authority = url.slice(start[0].length).split(/[\\/?#]/, 1)[0] as string;
  const hostPort = authority.slice(authority.lastIndexOf('@') + 1);
  const bracket = hostPort.startsWith('[') ? hostPort.indexOf(']') : -1;
  const host = bracket > 0 ? hostPort.slice(1, bracket) : (hostPort.split(':', 1)[0] as string);
  if (!host) return undefined;
  const scheme = (start[1] ?? start[2] ?? '').toLowerCase();
  const rest = bracket > 0 ? hostPort.slice(bracket + 1) : hostPort.slice(host.length);
  return {
    scheme,
    host: asciiHost(host),
    port: portOf(scheme, rest.startsWith(':') ? rest.slice(1) : undefined),
  };
}

// Not with an `@` before the path: what is in front of one is no host.
const BARE_V6 = /^([0-9a-f:.]+(?:%[^\]@/?#\\]*)?)(?:$|[/?#\\]|\][^@/?#\\]*(?:$|[/?#\\]))/i;

/**
 * An IPv6 address without its brackets, as `net.connect` and an application
 * that writes `http://[${value}]/` take it. Read as `host:port`, `::1` names
 * nothing and `fd00:ec2::254` the host `fd00`.
 */
function bareV6(text: string): Target | undefined {
  const host = text.includes(':') ? BARE_V6.exec(text)?.[1]?.toLowerCase() : undefined;
  return host?.includes(':') && addressOf(host) ? { scheme: '', host } : undefined;
}

/** What a request value names when it is read as a URL, or else as `host:port`. */
export function namedIn(value: string): Target | undefined {
  const text = value.trim();
  return targetOf(text) ?? bareV6(stripped(text)) ?? targetOf(`//${text}`);
}

/** The host a request value names: the host of a URL, or the value as a host. */
export function hostIn(value: string): string | undefined {
  return namedIn(value)?.host;
}
