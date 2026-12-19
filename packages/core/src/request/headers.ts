import { lenientForms } from '../decode/lenient.ts';
import { percentDecode } from '../decode/percent.ts';
import { MAX_FIELDS } from './body/types.ts';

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
    if (out.length >= MAX_FIELDS) break;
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

/** Splits a request target into raw path and raw query without normalising it. */
export function splitTarget(url: string): { rawPath: string; rawQuery: string } {
  let rest = url;
  const hash = rest.indexOf('#');
  if (hash !== -1) rest = rest.slice(0, hash);
  const scheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.exec(rest);
  if (scheme) {
    const afterAuthority = rest.slice(scheme[0].length);
    const slash = afterAuthority.search(/[/?]/);
    rest = slash === -1 ? '/' : afterAuthority.slice(slash);
  }
  const q = rest.indexOf('?');
  let rawPath = q === -1 ? rest : rest.slice(0, q);
  const rawQuery = q === -1 ? '' : rest.slice(q + 1);
  if (!rawPath.startsWith('/')) rawPath = `/${rawPath}`;
  return { rawPath, rawQuery };
}
