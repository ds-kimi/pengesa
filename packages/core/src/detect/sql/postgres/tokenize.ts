import { scanBlockComment, scanLineComment } from '../scan/comments.ts';
import { plainAt } from '../scan/plain.ts';
import { scanQuoted } from '../scan/quoted.ts';
import { delimited, type Token, type TokenizeOptions } from '../token.ts';
import { dollarTag, scanDollar, stringPrefix } from './strings.ts';

function startsComment(sql: string, i: number): boolean {
  const two = sql.slice(i, i + 2);
  return two === '--' || two === '/*';
}

function commentAt(sql: string, i: number): Token | undefined {
  if (!startsComment(sql, i)) return undefined;
  if (sql[i] === '-') return delimited('comment', i, scanLineComment(sql, i, 2, true), 2, 0);
  return { ...delimited('comment', i, scanBlockComment(sql, i, true), 2, 2), nests: true };
}

/** A string, quoted name or dollar-quoted string that starts at `i`. */
function quotedAt(sql: string, i: number, options: TokenizeOptions): Token | undefined {
  const prefix = stringPrefix(sql, i);
  const quote = sql[i + prefix];
  if (quote === "'") {
    // N'...' follows the setting like '...'; B, X and U& never read a backslash as an escape.
    const follows = prefix === 0 || 'nN'.includes(sql[i] as string);
    const escapes = 'eE'.includes(sql[i] as string) || (follows && !!options.backslashEscapes);
    const scan = scanQuoted(sql, i + prefix, quote, escapes);
    return delimited('string', i, scan, prefix + 1, 1, escapes);
  }
  if (quote === '"') {
    return delimited('quoted', i, scanQuoted(sql, i + prefix, quote, false), prefix + 1, 1);
  }
  const tag = quote === '$' ? dollarTag(sql, i) : undefined;
  if (tag) return delimited('string', i, scanDollar(sql, i, tag), tag.length, tag.length);
  return undefined;
}

/**
 * Splits a Postgres query into tokens that cover it end to end. It never
 * throws: text it cannot place becomes an `unknown` token, and a string or
 * comment that is not closed runs to the end with `closed: false`.
 */
export function tokenizePostgres(sql: string, options: TokenizeOptions = {}): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const token = commentAt(sql, i) ?? quotedAt(sql, i, options) ?? plainAt(sql, i, startsComment);
    tokens.push(token);
    i = token.end;
  }
  return tokens;
}
