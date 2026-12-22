import type { SqlDialect } from '../../sql/inject.ts';
import type { Token } from '../../sql/token.ts';

/** Which bound value a parameter reads: a position from 0, or a name. */
export type ParamRef = { index: number } | { name: string };

export interface Lexeme {
  kind: 'word' | 'name' | 'value' | 'param' | 'op' | 'punct';
  /** Lower-cased for a word or name; the unescaped text of a value. */
  text: string;
  /** Offset in the query, to tell adjacent pieces from spaced ones. */
  at: number;
  param?: ParamRef;
}

/** Numbers the anonymous parameters of one query in the order they appear. */
export class ParamCounter {
  private next = 0;
  private readonly dialect: SqlDialect;

  constructor(dialect: SqlDialect) {
    this.dialect = dialect;
  }

  /** `$1` reads the first value; postgres.js 3 writes every value as `$0`. */
  dollar(sql: string, token: Token): Lexeme {
    const n = Number(sql.slice(token.start + 1, token.end));
    const index = n === 0 ? this.next++ : n - 1;
    return { kind: 'param', text: '$', at: token.start, param: { index } };
  }

  /** A `?` placeholder, or `?NNN` in SQLite; Postgres reads `?` as an operator. */
  question(at: number, number: string | undefined): Lexeme | undefined {
    if (this.dialect === 'postgres') return undefined;
    const index = number ? Number(number) - 1 : this.next;
    this.next = Math.max(this.next, index + 1);
    return { kind: 'param', text: '?', at, param: { index } };
  }
}

/**
 * Splits an operator holding `?` placeholders (`=?`, `?)`) into its pieces.
 * `??` is one value in the drivers of MySQL: a name they quote.
 */
function splitQuestions(lexeme: Lexeme, sql: string, counter: ParamCounter): Lexeme[] {
  const out: Lexeme[] = [];
  let at = lexeme.at;
  for (const part of lexeme.text.split(/(\?\??)/)) {
    if (part === '?') {
      const number = /^\d+/.exec(sql.slice(at + 1))?.[0];
      out.push(counter.question(at, number) ?? { ...lexeme, text: part, at });
    } else if (part === '??') {
      const name = counter.question(at, undefined);
      out.push({ ...(name ?? lexeme), text: part, at });
    } else if (part) out.push({ ...lexeme, text: part, at });
    at += part.length;
  }
  return out;
}

/**
 * The pieces `lexeme` stands for once parameters are recognised. A named
 * parameter is a `:`, `@` or `$` right against a word; `::` is a cast.
 */
export function paramsIn(
  lexeme: Lexeme,
  before: Lexeme[],
  sql: string,
  counter: ParamCounter,
): Lexeme[] {
  if (lexeme.kind === 'op' && lexeme.text.includes('?'))
    return splitQuestions(lexeme, sql, counter);
  const last = before[before.length - 1];
  const sigil = last && ':@$'.includes(last.text) && last.at + 1 === lexeme.at;
  if (
    lexeme.kind === 'value' &&
    last?.kind === 'param' &&
    last.text === '?' &&
    last.at + 1 === lexeme.at
  )
    return [];
  if (!sigil || lexeme.kind !== 'word' || before[before.length - 2]?.text === ':') return [lexeme];
  before.pop();
  return [{ kind: 'param', text: last.text, at: last.at, param: { name: lexeme.text } }];
}
