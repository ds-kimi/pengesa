import { groupEnd, splitTop } from '../../lex/groups.ts';
import type { Lexeme } from '../../lex/lexemes.ts';
import { isName, isPunct, isWord } from '../../lex/scope.ts';
import type { QueryValues } from '../../value.ts';
import type { Held } from '../held.ts';

/** A query with the values bound to it. */
export interface Sent {
  sql: string;
  values: QueryValues;
}

const INTEGER = /^(0|-?[1-9]\d{0,8})$/;
const SAME = /^(text|varchar|character varying)$/;
// Types that write a value again in their own way, and the text they leave as it is.
const REWRITES: ReadonlyArray<[type: RegExp, same: RegExp]> = [
  [/^uuid$/, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/],
  [/^(int|integer|int4|int8|bigint)$/, INTEGER],
  [/^(bool|boolean)$/, /^(true|false)$/],
];

/** A literal exactly as Postgres reads it, or undefined: an escape is not worked out. */
export function literal(sql: string, { at, text }: Lexeme): Held {
  if (/^\d/.test(text) && sql.startsWith(text, at)) return INTEGER.test(text) ? text : undefined;
  if (/^\$\w*\$/.test(sql.slice(at, at + 70))) return text;
  const start = /^e/i.test(sql[at] ?? '') ? at + 1 : at;
  const written = `'${text.replaceAll("'", "''")}'`;
  return !text.includes('\\') && sql.startsWith(written, start) ? text : undefined;
}

function bound({ param }: Lexeme, values: QueryValues): Held {
  if (!Array.isArray(values) || !param || !('index' in param)) return undefined;
  const value: unknown = values[param.index];
  if (value === null || value === undefined) return null;
  return ['string', 'number', 'bigint', 'boolean'].includes(typeof value)
    ? String(value)
    : undefined;
}

/** `value` once cast to the type that `words` write. */
function cast(value: Held, words: readonly Lexeme[]): Held {
  const type = words.every(isName) ? words.map(({ text }) => text).join(' ') : '';
  if (typeof value !== 'string' || SAME.test(type)) return type ? value : undefined;
  return REWRITES.some(([name, same]) => name.test(type) && same.test(value)) ? value : undefined;
}

/** The text an argument stands for: a literal, a parameter or NULL, cast or not. */
export function textOf(sent: Sent, side: readonly Lexeme[]): Held {
  const [first, second] = side;
  const isCast = isWord(first, 'cast') && isPunct(second, '(');
  const open = isCast ? 1 : 0;
  const end = isPunct(side[open], '(') ? groupEnd(side, open) : 0;
  if (!first || end < 0) return undefined;
  let value: Held;
  if (isCast) {
    const [inner = [], type = []] = splitTop(side.slice(2, end), (l) => isWord(l, 'as'));
    value = cast(textOf(sent, inner), type);
  } else if (end) value = textOf(sent, side.slice(1, end));
  else if (first.kind === 'param') value = bound(first, sent.values);
  else if (first.kind === 'value') value = literal(sent.sql, first);
  else if (isWord(first, 'null')) value = null;
  else if (isWord(first, 'true') || isWord(first, 'false')) value = first.text;
  const rest = side.slice(end + 1);
  if (!rest.length) return value;
  const casts = splitTop(rest, (l, i) => isPunct(l, ':') && isPunct(rest[i + 1], ':'));
  if (casts[0]?.length) return undefined;
  return casts.slice(1).reduce((held, words) => cast(held, words.slice(1)), value);
}
