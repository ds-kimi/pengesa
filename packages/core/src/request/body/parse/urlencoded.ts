import { lenientForms } from '../../../decode/lenient.ts';
import { percentDecode } from '../../../decode/percent.ts';
import { bytesOf } from '../text/bytes.ts';
import { charsetForms } from '../text/charset.ts';
import { MAX_FIELDS } from '../types.ts';

/** Names in brackets read from one field name: no application looks deeper. */
const MAX_DEPTH = 8;

/** The forms of a broken escape; `qs` decodes the brackets before it gives up on the rest. */
function broken(text: string): string[] {
  const open = text.replace(/%5b/gi, '[').replace(/%5d/gi, ']');
  const forms = lenientForms(text, true);
  return open === text ? forms : [...new Set([...forms, ...lenientForms(open, true)])];
}

/** The forms a value has for a parser that reads its escapes as bytes of one of `charsets`. */
function inCharset(value: string, charsets: readonly string[]): string[] {
  if (!charsets.length || !value.includes('%')) return [];
  const binary = value
    .replace(/\+/g, ' ')
    .replace(/%([\da-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  return charsetForms(bytesOf(binary), charsets);
}

/**
 * A field name and the names in it: `sort[price]=asc` is `{ sort: { price } }`
 * to `qs`, and the application gets `price` alone as a key. So is `sort.price`
 * to Hono (`dot`) and to `qs` (`allowDots`).
 */
export function nameParts(name: string): string[] {
  if (!/[.[]/.test(name)) return [name];
  const inner = [...name.matchAll(/\[([^[\]]+)\]/g)].map((m) => m[1] as string).slice(0, MAX_DEPTH);
  const words = name.split(/[.[\]]+/, MAX_DEPTH);
  // What `qs` makes of brackets that do not close, or nest deeper than it goes, is one name.
  const rest = [...name.matchAll(/\[/g)].slice(0, MAX_DEPTH).map((m) => name.slice(m.index));
  const head = name.split('[', 1)[0] as string;
  return [...new Set([name, head, ...rest, ...inner, ...words])].filter(Boolean);
}

/** Name and value of `a=1`, cut at `at`. */
function cutAt(pair: string, at: number): [string, string] {
  return at === -1 ? [pair, ''] : [pair.slice(0, at), pair.slice(at + 1)];
}

/**
 * Splits `a=1&b=2`, decoding `+` and percent escapes. A value with an
 * escape that does not decode is listed again in each form a forgiving
 * decoder gives it (see `lenientForms`), and so is one in a charset of the
 * client's choice. `a[b=c]=1` is listed twice: `qs` ends the name at `]=`,
 * others at the first `=`.
 */
export function parseUrlEncoded(
  input: string,
  limit: number = MAX_FIELDS,
  charsets: readonly string[] = [],
): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const pair of input.split('&')) {
    if (out.length >= limit) break;
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const bracket = pair.indexOf(']=');
    const cuts = bracket !== -1 && bracket + 1 > eq ? [eq, bracket + 1] : [eq];
    for (const [key, value] of cuts.map((at) => cutAt(pair, at))) {
      const name = percentDecode(key, true);
      const text = percentDecode(value, true);
      out.push([name, text]);
      for (const form of broken(value)) out.push([name, form]);
      for (const form of [...broken(key), ...inCharset(key, charsets)])
        if (form !== name) out.push([form, text]);
      for (const form of inCharset(value, charsets)) if (form !== text) out.push([name, form]);
    }
  }
  return out;
}
