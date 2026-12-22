import { valuesOf } from '../../../context/candidates.ts';
import type { RequestContext } from '../../../context/context.ts';

const WORDS = /"(?:[^"]|"")*"|`(?:[^`]|``)*`|[\w$]+/g;
// Words of the language: `?action=delete` does not make a DELETE the client's.
const SQL = /^(?:select|insert|update|delete|from|into|where|order|group|by|and|or|set|as|on)$/;

/**
 * True when a name in the shape is one the client sent: a column to sort by
 * or a table. It is a value of the request, and a list of queries copied
 * from the inventory must not allow what a client once asked for.
 */
export function holdsValue(shape: string, sent: ReadonlySet<string>): boolean {
  for (const word of shape.match(WORDS) ?? []) {
    const name = (/^["`]/.test(word) ? word.slice(1, -1) : word).toLowerCase();
    if (sent.has(name) && !SQL.test(name)) return true;
    // `AS "Total of ann"`: only a quoted name has anything but letters in it.
    if (/[^\w$]/.test(name) && [...sent].some((text) => text.length > 2 && name.includes(text)))
      return true;
  }
  return false;
}

/** True when a part of the name is what the client sent, as in `<tenant>.example.com`. */
export function partSent(host: string, sent: ReadonlySet<string>): boolean {
  const parts = host.split('.').slice(0, -1);
  return parts.some((part) => /[a-z]/.test(part) && sent.has(part));
}

/** The texts a request holds, to compare names with. */
export function textsOf(context: RequestContext): ReadonlySet<string> {
  const values = valuesOf(context).filter(({ isKey, source }) => !isKey && source !== 'header');
  return new Set(values.map(({ value }) => value.trim().toLowerCase()));
}
