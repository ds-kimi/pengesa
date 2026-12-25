import type { Lexeme } from '../../lex/lexemes.ts';
import { isName, isPunct, isWord } from '../../lex/scope.ts';
import type { Held } from '../held.ts';
import type { Change } from '../state.ts';
import { literal } from './value.ts';

// Postgres cuts a name there.
const LONGEST_NAME = 63;

/** A name as Postgres keeps it: `"A"` is not `a`, and `A` is. */
function nameOf(sql: string, lexeme: Lexeme | undefined): string | undefined {
  if (!lexeme || !isName(lexeme)) return undefined;
  const { at, kind, text } = lexeme;
  const from = kind === 'name' ? at + 1 : at;
  const raw = sql.slice(from, from + text.length);
  if (raw.toLowerCase() !== text || text.length > LONGEST_NAME) return undefined;
  if (kind === 'name') return raw;
  // Postgres lower-cases the letters of ASCII, and others as its locale says.
  return /^[\x20-\x7e]*$/.test(raw) ? text : undefined;
}

type Point = 'savepoint' | 'release' | 'back';

function pointChange(sql: string, lexemes: readonly Lexeme[], kind: Point): Change {
  const name = nameOf(sql, lexemes.at(-1));
  return name === undefined ? { kind: 'lost' } : { kind, name };
}

/** BEGIN, COMMIT, SAVEPOINT and the like; undefined for any other statement. */
export function transactionChange(sql: string, lexemes: readonly Lexeme[]): Change | undefined {
  const [first, second] = lexemes;
  const words = lexemes.flatMap(({ kind, text }) => (kind === 'word' ? [text] : []));
  const chain = words.includes('chain') && !words.includes('no');
  if (first?.kind !== 'word' || isWord(second, 'prepared')) return undefined;
  switch (first.text) {
    case 'begin':
      return { kind: 'begin' };
    case 'start':
    case 'prepare':
      if (!isWord(second, 'transaction')) return undefined;
      return first.text === 'start' ? { kind: 'begin' } : { kind: 'commit', chain: false };
    case 'commit':
    case 'end':
      return { kind: 'commit', chain };
    case 'rollback':
    case 'abort':
      return words.includes('to') ? pointChange(sql, lexemes, 'back') : { kind: 'rollback', chain };
    case 'savepoint':
    case 'release':
      return pointChange(sql, lexemes, first.text);
    default:
      return undefined;
  }
}

/** What `SET name = ...` writes; `DEFAULT` is what the connection began with. */
function writtenValue(sql: string, side: readonly Lexeme[], initial: Held): Held {
  const [only, more] = side;
  if (!only || more) return undefined;
  if (isWord(only, 'default')) return initial;
  return only.kind === 'value' ? literal(sql, only) : nameOf(sql, only);
}

/** `SET`, `RESET` and `DISCARD ALL`, when they are about `setting`. */
export function setChange(
  sql: string,
  lexemes: readonly Lexeme[],
  setting: string,
  initial: Held,
): Change | undefined {
  const [first, second, third] = lexemes;
  const reset = { kind: 'set', value: initial, local: false, maybe: false } as const;
  if (isWord(first, 'discard')) return isWord(second, 'all') ? reset : undefined;
  if (!isWord(first, 'set') && !isWord(first, 'reset')) return undefined;
  if (isWord(first, 'reset') && isWord(second, 'all')) return { ...reset, all: true };
  const scope = !isPunct(third, '.') && (isWord(second, 'local') || isWord(second, 'session'));
  let end = scope ? 3 : 2;
  while (isPunct(lexemes[end], '.')) end += 2;
  const name = lexemes.slice(scope ? 2 : 1, end).map(({ text }) => text);
  if (name.join('') !== setting) return undefined;
  if (isWord(first, 'reset')) return reset;
  const sign = lexemes[end];
  const reads = isWord(sign, 'to') || sign?.text === '=';
  const value = reads ? writtenValue(sql, lexemes.slice(end + 1), initial) : undefined;
  return {
    kind: 'set',
    value: value === '' ? null : value,
    local: isWord(second, 'local'),
    maybe: false,
  };
}
