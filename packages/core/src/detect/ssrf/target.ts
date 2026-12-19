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
  return written && /^\d{1,5}$/.test(written) ? Number(written) : DEFAULT_PORTS[scheme];
}

/**
 * Characters that URL parsing turns into a dot in a host name (UTS #46),
 * so `127\u30020\u30020\u30021` is dialled as 127.0.0.1.
 */
const DOT_LIKE = /[\u3002\uFF0E\uFF61]/g;

const URL_START = /^(?:([A-Za-z][A-Za-z0-9+.-]*):)?[\\/]{2}/;

/**
 * What URL parsing removes before it reads anything: tabs and line breaks
 * anywhere, control characters and spaces at either end. `127.0.\t0.1` is
 * dialled as 127.0.0.1. https://url.spec.whatwg.org/#concept-basic-url-parser
 */
function stripped(url: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are the point.
  return url.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '');
}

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
  const scheme = (start[1] ?? '').toLowerCase();
  const rest = bracket > 0 ? hostPort.slice(bracket + 1) : hostPort.slice(host.length);
  return {
    scheme,
    host: host.replace(DOT_LIKE, '.').toLowerCase(),
    port: portOf(scheme, rest.startsWith(':') ? rest.slice(1) : undefined),
  };
}

/** What a request value names when it is read as a URL, or else as `host:port`. */
export function namedIn(value: string): Target | undefined {
  const text = value.trim();
  return targetOf(text) ?? targetOf(`//${text}`);
}

/** The host a request value names: the host of a URL, or the value as a host. */
export function hostIn(value: string): string | undefined {
  return namedIn(value)?.host;
}
