import { isStringList, show } from '../config/values.ts';
import { asciiHost } from '../detect/ssrf/host.ts';

/** One entry of `outbound.allow`, split into its host and optional port. */
interface HostEntry {
  host: string;
  /** True for `*.example.com`: subdomains match, the bare name does not. */
  wildcard: boolean;
  port: number | undefined;
}

/** Decides whether the app may connect to `host` on `port`. */
export type OutboundAllow = (host: string, port: number | undefined) => boolean;

const ENTRY = /^(\*\.)?(\[[0-9a-f:.]+\]|[^:\s[\]]+)(?::(\d{1,5}))?$/i;

/**
 * One spelling of a host: `API.example.com.` and `[::1]` are what they reach
 * without the signs. A name in another script is its `xn--` form, which is what
 * a URL client dials.
 */
export function bareHost(host: string): string {
  return asciiHost(host.replace(/^\[|\]$/g, '')).replace(/\.$/, '');
}

function parseEntry(text: string): HostEntry | undefined {
  const trimmed = text.trim();
  // A bare IPv6 address has colons that are not a port.
  if (/^[0-9a-f:.]+$/i.test(trimmed) && trimmed.split(':').length > 2)
    return { host: bareHost(trimmed), wildcard: false, port: undefined };
  const m = ENTRY.exec(trimmed);
  if (!m) return undefined;
  const port = m[3] === undefined ? undefined : Number(m[3]);
  if (port !== undefined && (port < 1 || port > 65535)) return undefined;
  return { host: bareHost(m[2] as string), wildcard: m[1] !== undefined, port };
}

/**
 * Reads `outbound`: the allowed host entries, or undefined when outbound
 * connections are not checked at all.
 */
export function readOutbound(raw: unknown, problems: string[]): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  const shape =
    'outbound must be an object like { allow: ["api.example.com", "*.example.org:443"] }';
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    problems.push(shape);
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record))
    if (key !== 'allow') problems.push(`outbound: unknown option "${key}"`);
  if (!isStringList(record.allow)) {
    problems.push(`outbound.allow must be a list of host names (got ${show(record.allow)})`);
    return undefined;
  }
  for (const entry of record.allow)
    if (!parseEntry(entry))
      problems.push(`outbound.allow: "${entry}" is not a host, *.host or host:port`);
  return [...record.allow];
}

/**
 * Compiles `outbound.allow`. Host names compare without case and without a
 * trailing dot; an entry without a port allows every port.
 */
export function compileOutboundAllow(list: readonly string[]): OutboundAllow {
  const entries = list.map(parseEntry).filter((entry) => entry !== undefined);
  return (host, port) => {
    const name = bareHost(host);
    return entries.some((entry) => {
      if (entry.port !== undefined && entry.port !== port) return false;
      return entry.wildcard ? name.endsWith(`.${entry.host}`) : name === entry.host;
    });
  };
}
