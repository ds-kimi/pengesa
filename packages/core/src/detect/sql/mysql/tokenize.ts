import { plainAt } from '../scan/plain.ts';
import { scanQuoted } from '../scan/quoted.ts';
import { delimited, type Token, type TokenizeOptions } from '../token.ts';
import { commentAt, startsComment } from './comments.ts';

/**
 * Length of what may stand directly before a quote and belong to the string:
 * `N`, `X`, `B`, or a character set introducer such as `_utf8mb4`.
 * https://dev.mysql.com/doc/refman/8.4/en/charset-introducer.html
 */
const PREFIX = /(?:[nNxXbB]|_[A-Za-z0-9]+)(?=')/y;

function prefixAt(sql: string, i: number): number {
  PREFIX.lastIndex = i;
  return PREFIX.exec(sql)?.[0].length ?? 0;
}

/**
 * A string or quoted name that starts at `i`. A backslash escapes in '...'
 * and "..." unless the server runs with NO_BACKSLASH_ESCAPES; "..." is a
 * name instead of a string under ANSI_QUOTES, and then takes no backslash.
 */
function quotedAt(sql: string, i: number, options: TokenizeOptions): Token | undefined {
  const prefix = prefixAt(sql, i);
  const quote = sql[i + prefix];
  const backslash = options.backslashEscapes !== false;
  if (quote === "'" || (quote === '"' && !options.ansiQuotes)) {
    const scan = scanQuoted(sql, i + prefix, quote, backslash);
    return delimited('string', i, scan, prefix + 1, 1, backslash);
  }
  if (quote === '"' || quote === '`') {
    return delimited('quoted', i, scanQuoted(sql, i, quote, false), 1, 1);
  }
  return undefined;
}

/**
 * Splits a MySQL or MariaDB query into tokens that cover it end to end.
 * Like the other tokenizers it never throws.
 */
export function tokenizeMysql(sql: string, options: TokenizeOptions = {}): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const token = commentAt(sql, i) ?? quotedAt(sql, i, options) ?? plainAt(sql, i, startsComment);
    tokens.push(token);
    i = token.end;
  }
  return tokens;
}
