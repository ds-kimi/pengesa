import { valuesOf } from '../../../context/candidates.ts';
import type { RequestContext } from '../../../context/context.ts';

const WORDS = /"(?:[^"]|"")*"|`(?:[^`]|``)*`|[\w$]+/g;
// Words of the language: `?action=delete` does not make a DELETE the client's.
const SQL =
  /^(?:select|insert|update|delete|from|into|where|order|group|by|and|or|set|as|on|asc|desc)$/;

/** The name a word of a query stands for: `"a""b"` is `a"b`. */
function bareName(word: string): string {
  const quote = word[0] as string;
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
    // `AS "Total of ann"`: only a quoted name has anything but letters in it.
    if (!/[^\w$]/.test(name)) continue;
    if (name.split(/[^\w$]+/).some((part) => sent.has(part) && !SQL.test(part))) return true;
    if ([...sent].some((text) => text.length > 2 && name.includes(text))) return true;
  }
  return false;
}

/** True when a part of the name is what the client sent, as in `<tenant>.example.com`. */
export function partSent(host: string, sent: ReadonlySet<string>): boolean {
  const parts = host.split('.').slice(0, -1);
  return parts.some((part) => /[a-z]/.test(part) && sent.has(part));
}

// Every browser sends these, with words such as `document` that are tables too.
const COMMON =
  /^(?:accept|cache-|connection|content-|dnt|expect|host|if-|keep-alive|origin|pragma|priority|range|referer|sec-|te$|upgrade|user-agent|via|x-forwarded-|x-requested-with)/;

/** The texts a request holds, to compare names with. */
export function textsOf(context: RequestContext): ReadonlySet<string> {
  const values = valuesOf(context).filter(
    ({ isKey, source, key }) => !isKey && !(source === 'header' && COMMON.test(key ?? '')),
  );
  return new Set(values.map(({ value }) => value.trim().toLowerCase()));
}

// `-created_at`, `name:desc`, `id,name`, `users.name`: how a client names columns.
const COLUMNS = /^[-+]?[\w$]+(?:[.,:;|][-+]?[\w$]+)*$/;

/** The same texts, with each name of a list of columns on its own. */
export function namesIn(sent: ReadonlySet<string>): ReadonlySet<string> {
  const lists = [...sent].filter((text) => text.length <= 1_000 && COLUMNS.test(text));
  return new Set([...sent, ...lists.flatMap((text) => text.split(/[^\w$]+/))].filter(Boolean));
}
