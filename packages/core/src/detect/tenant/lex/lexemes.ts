import type { SqlDialect } from '../../sql/inject.ts';
import { tokenizeMysql } from '../../sql/mysql/tokenize.ts';
import { tokenizePostgres } from '../../sql/postgres/tokenize.ts';
import { tokenizeSqlite } from '../../sql/sqlite/tokenize.ts';
import type { Token } from '../../sql/token.ts';
import { type Lexeme, ParamCounter, paramsIn } from './params.ts';

export type { Lexeme } from './params.ts';

const TOKENIZERS: Readonly<Record<SqlDialect, (sql: string) => Token[]>> = {
  postgres: tokenizePostgres,
  mysql: tokenizeMysql,
  sqlite: tokenizeSqlite,
};

/** The content of a string or quoted name, with its escapes undone. */
function unquote(sql: string, token: Token): string {
  const inner = sql.slice(token.innerStart, token.innerEnd);
  const quote = sql[token.innerStart - 1] ?? '';
  const doubled = quote === "'" || quote === '"' || quote === '`' ? quote + quote : undefined;
  const plain = doubled ? inner.replaceAll(doubled, quote) : inner;
  return token.backslash ? plain.replace(/\\(.)/gs, '$1') : plain;
}

function lexemeOf(sql: string, token: Token): Lexeme {
  const text = sql.slice(token.start, token.end);
  switch (token.kind) {
    case 'word':
      return { kind: 'word', text: text.toLowerCase(), at: token.start };
    case 'quoted':
      return { kind: 'name', text: unquote(sql, token).toLowerCase(), at: token.start };
    case 'string':
      return { kind: 'value', text: unquote(sql, token), at: token.start };
    case 'number':
      return { kind: 'value', text, at: token.start };
    default:
      return { kind: token.kind === 'punct' ? 'punct' : 'op', text, at: token.start };
  }
}

/**
 * Takes the `@` of `id=@id` off the operator the tokenizer put it in. In
 * Postgres `=@` is an operator, and `@@name` in MySQL is no parameter.
 */
function splitSign(before: Lexeme[], at: number, dialect: SqlDialect): void {
  const last = before[before.length - 1];
  if (dialect === 'postgres' || last?.kind !== 'op' || !/[^@]@$/.test(last.text)) return;
  const sign = last.at + last.text.length - 1;
  if (sign + 1 !== at) return;
  before[before.length - 1] = { ...last, text: last.text.slice(0, -1) };
  before.push({ kind: 'op', text: '@', at: sign });
}

/**
 * MySQL reads `&&` as AND and, unless its mode says otherwise, `||` as OR,
 * also right before another operator: `a ||!b`, `a ||-1`.
 */
function withWords(lexeme: Lexeme): Lexeme[] {
  const two = lexeme.kind === 'op' ? lexeme.text.slice(0, 2) : '';
  if (two !== '&&' && two !== '||') return [lexeme];
  const word: Lexeme = { ...lexeme, kind: 'word', text: two === '&&' ? 'and' : 'or' };
  const rest = lexeme.text.slice(2);
  return rest ? [word, { ...lexeme, text: rest, at: lexeme.at + 2 }] : [word];
}

/**
 * The meaningful pieces of a query for the tenant check: spaces and
 * comments dropped, names lower-cased, strings unescaped, and every bound
 * parameter (`$1`, `?`, `?2`, `:name`, `@name`, `$name`) turned into one
 * `param` piece that knows which value it reads.
 */
export function lexemesOf(sql: string, dialect: SqlDialect): Lexeme[] {
  const out: Lexeme[] = [];
  const counter = new ParamCounter(dialect);
  for (const token of TOKENIZERS[dialect](sql)) {
    if (token.kind === 'space' || token.kind === 'comment') continue;
    const lexeme = token.kind === 'param' ? counter.dollar(sql, token) : lexemeOf(sql, token);
    if (lexeme.kind === 'word') splitSign(out, lexeme.at, dialect);
    for (const piece of paramsIn(lexeme, out, sql, counter))
      out.push(...(dialect === 'mysql' ? withWords(piece) : [piece]));
  }
  return out;
}
