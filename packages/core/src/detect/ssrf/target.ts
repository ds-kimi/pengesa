/** The parts of a URL the SSRF check needs. */
export interface Target {
  /** Lowercase, without `:`; empty for a scheme-relative URL (`//host`). */
  scheme: string;
  /** Lowercase, without brackets, user info or port. */
  host: string;
}

/**
 * Characters that URL parsing turns into a dot in a host name (UTS #46),
 * so `127\u30020\u30020\u30021` is dialled as 127.0.0.1.
 */
const DOT_LIKE = /[\u3002\uFF0E\uFF61]/g;

const URL_START = /^\s*(?:([A-Za-z][A-Za-z0-9+.-]*):)?[\\/]{2}/;

/**
 * Reads the scheme and host of a URL the way a browser does, so that what
 * is checked is what gets dialled: `\` counts as `/`, and everything up to
 * the last `@` of the authority is user info (`http://example.com@127.0.0.1/`
 * goes to 127.0.0.1). Undefined for text that is not an absolute URL.
 */
export function targetOf(url: string): Target | undefined {
  const start = URL_START.exec(url);
  if (!start) return undefined;
  const authority = url.slice(start[0].length).split(/[\\/?#]/, 1)[0] as string;
  const hostPort = authority.slice(authority.lastIndexOf('@') + 1);
  const bracket = hostPort.startsWith('[') ? hostPort.indexOf(']') : -1;
  const host = bracket > 0 ? hostPort.slice(1, bracket) : (hostPort.split(':', 1)[0] as string);
  if (!host) return undefined;
  return {
    scheme: (start[1] ?? '').toLowerCase(),
    host: host.replace(DOT_LIKE, '.').toLowerCase(),
  };
}

/** The host a request value names: the host of a URL, or the value as a host. */
export function hostIn(value: string): string | undefined {
  const text = value.trim();
  return targetOf(text)?.host ?? targetOf(`//${text}`)?.host;
}
