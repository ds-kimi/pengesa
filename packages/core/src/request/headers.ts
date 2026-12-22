import { lenientForms } from '../decode/lenient.ts';
import { percentDecode } from '../decode/percent.ts';
import { MAX_HEAD_FIELDS } from './body/types.ts';

export type HeaderInput =
  | { forEach(cb: (value: string, key: string) => void): void }
  | Iterable<readonly [string, string]>
  | Readonly<Record<string, string | readonly string[] | undefined>>;

function addHeader(map: Map<string, string>, name: string, value: string): void {
  const key = name.toLowerCase();
  const prev = map.get(key);
  map.set(key, prev === undefined ? value : `${prev}${key === 'cookie' ? '; ' : ', '}${value}`);
}

/**
 * Reads headers from a `Headers` object, a list of pairs or a Node-style
 * record. Names are lowercased; repeated headers are joined with `, `
 * (cookies with `; `).
 */
export function collectHeaders(input: HeaderInput | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!input) return map;
  if (typeof (input as { forEach?: unknown }).forEach === 'function' && !Array.isArray(input)) {
    (input as { forEach(cb: (value: string, key: string) => void): void }).forEach((value, key) => {
      addHeader(map, key, value);
    });
    return map;
  }
  if (typeof (input as Iterable<unknown>)[Symbol.iterator] === 'function') {
    for (const [name, value] of input as Iterable<readonly [string, string]>)
      addHeader(map, name, value);
    return map;
  }
  const record = input as Record<string, string | readonly string[] | undefined>;
  for (const [name, value] of Object.entries(record)) {
    if (typeof value === 'string') addHeader(map, name, value);
    else if (value !== undefined) for (const v of value) addHeader(map, name, v);
  }
  return map;
}

/** Parses a Cookie header. Values are percent-decoded, as most frameworks do. */
export function parseCookies(header: string | undefined): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (!header) return out;
  for (const part of header.split(';')) {
    if (out.length >= MAX_HEAD_FIELDS) break;
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2)
      value = value.slice(1, -1);
    if (!name) continue;
    out.push([name, percentDecode(value)]);
    for (const form of lenientForms(value)) out.push([name, form]);
  }
  return out;
}

export interface Target {
  rawPath: string;
  rawQuery: string;
  /**
   * The query for a router that starts it at `#` or `;` as well, when that is
   * another one. Fastify reads `/find#id=1` as `/find?id=1` (`;` too, before
   * version 5), and a server gets the `#` when the client is no browser.
   */
  looseQuery?: string;
}

/** Splits a request target into raw path and raw query without normalising it. */
export function splitTarget(url: string): Target {
  let rest = url;
  // Fastify 4 takes `http://host?/admin` for `/admin`: see `pathReadings`.
  let hidden: string | undefined;
  const scheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.exec(rest);
  if (scheme) {
    const afterAuthority = rest.slice(scheme[0].length);
    const slash = afterAuthority.search(/[/?#]/);
    rest = slash === -1 ? '/' : afterAuthority.slice(slash);
    hidden = /^[?#][^/]*(\/[^?#]*)/.exec(rest)?.[1];
  }
  const loose = /[?#;]/.exec(rest);
  const looseQuery = loose ? rest.slice(loose.index + 1) : '';
  rest = rest.split('#', 1)[0] as string;
  const q = rest.indexOf('?');
  let rawPath = q === -1 ? rest : rest.slice(0, q);
  const rawQuery = q === -1 ? '' : rest.slice(q + 1);
  if (!rawPath.startsWith('/')) rawPath = `/${rawPath}`;
  if (hidden) rawPath = `/?${hidden}`;
  return { rawPath, rawQuery, ...(looseQuery !== rawQuery && { looseQuery }) };
}
