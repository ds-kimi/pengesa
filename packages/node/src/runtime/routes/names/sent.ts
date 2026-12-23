import { BREAKS } from './texts.ts';

// Every database takes any letter beyond ASCII in a name without quotes. `[?]` is
// a place in an array, not a name of SQLite or SQL Server.
const WORDS = /"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^[\]?]*\]|[\w$\u{80}-\u{10ffff}]+/gu;
// Words of the language: `?action=delete` does not make a DELETE the client's.
const SQL =
  /^(?:select|insert|update|delete|from|into|where|order|group|by|and|or|set|as|on|asc|desc)$/;

/** The name a word of a query stands for: `"a""b"` is `a"b`. */
function bareName(word: string): string {
  const quote = word[0] as string;
  if (quote === '[') return word.slice(1, -1);
  if (quote !== '"' && quote !== '`') return word;
  return word.slice(1, -1).replaceAll(quote + quote, quote);
}

/**
 * True when a name in the shape is one the client sent: a column to sort by
 * or a table. It is a value of the request, and a list of queries copied
 * from the inventory must not allow what a client once asked for.
 */
export function holdsValue(shape: string, sent: ReadonlySet<string>): boolean {
  for (const word of shape.match(WORDS) ?? []) {
    const name = bareName(word).toLowerCase();
    if (sent.has(name) && !SQL.test(name)) return true;
    // Sent with its quotes on.
    if (sent.has(word.toLowerCase()) && !SQL.test(name)) return true;
    // `AS "Total of ann"`: only a quoted name has anything but letters in it.
    if (!BREAKS.test(name)) continue;
    if (name.split(BREAKS).some((part) => sent.has(part) && !SQL.test(part))) return true;
    if ([...sent].some((text) => text.length > 2 && name.includes(text))) return true;
  }
  return false;
}

/** True when a part of the name is what the client sent, as in `<tenant>.example.com`. */
export function partSent(host: string, sent: ReadonlySet<string>): boolean {
  const parts = host.split('.').slice(0, -1);
  return parts.some((part) => /[a-z]/.test(part) && sent.has(part));
}
