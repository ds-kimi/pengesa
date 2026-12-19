import { delimited, plain, type Token, type TokenizeOptions } from '../token.ts';
import { scanBlockComment, scanLineComment } from './comments.ts';
import { dollarTag, scanDollar, scanQuoted, stringPrefix } from './strings.ts';
import { scanNumber, scanOperator, scanSpace, scanWord } from './words.ts';

const PUNCT = '()[],;:.';

function commentAt(sql: string, i: number): Token | undefined {
  const two = sql.slice(i, i + 2);
  if (two === '--') return delimited('comment', i, scanLineComment(sql, i), 2, 0);
  if (two === '/*') return delimited('comment', i, scanBlockComment(sql, i), 2, 2);
  return undefined;
}

/** A string, quoted name or dollar-quoted string that starts at `i`. */
function quotedAt(sql: string, i: number, options: TokenizeOptions): Token | undefined {
  const prefix = stringPrefix(sql, i);
  const quote = sql[i + prefix];
  if (quote === "'") {
    const escapes = prefix === 1 ? 'eE'.includes(sql[i] as string) : options.backslashEscapes;
    const scan = scanQuoted(sql, i + prefix, quote, escapes === true);
    return delimited('string', i, scan, prefix + 1, 1, escapes === true);
  }
  if (quote === '"') {
    return delimited('quoted', i, scanQuoted(sql, i + prefix, quote, false), prefix + 1, 1);
  }
  const tag = quote === '$' ? dollarTag(sql, i) : undefined;
  if (tag) return delimited('string', i, scanDollar(sql, i, tag), tag.length, tag.length);
  return undefined;
}

function plainAt(sql: string, i: number): Token {
  const space = scanSpace(sql, i);
  if (space > i) return plain('space', i, space);
  const word = scanWord(sql, i);
  if (word > i) return plain('word', i, word);
  const number = scanNumber(sql, i);
  if (number.end > i) return plain(number.param ? 'param' : 'number', i, number.end);
  const operator = scanOperator(sql, i);
  if (operator > i) return plain('operator', i, operator);
  return plain(PUNCT.includes(sql[i] as string) ? 'punct' : 'unknown', i, i + 1);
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
    const token = commentAt(sql, i) ?? quotedAt(sql, i, options) ?? plainAt(sql, i);
    tokens.push(token);
    i = token.end;
  }
  return tokens;
}
