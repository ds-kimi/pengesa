import { scanBlockComment, scanLineComment } from '../scan/comments.ts';
import { plainAt } from '../scan/plain.ts';
import { scanQuoted, scanUntil } from '../scan/quoted.ts';
import { delimited, type Token } from '../token.ts';

// SQLite: '...' with '' and no backslash escape, X'...' blobs, names in
// "...", `...` or [...], `--` and `/* ... *\/` comments without nesting.
// https://www.sqlite.org/lang_keywords.html https://www.sqlite.org/lang_comment.html

function startsComment(sql: string, i: number): boolean {
  const two = sql.slice(i, i + 2);
  return two === '--' || two === '/*';
}

const endsOperator = (sql: string, i: number) => sql[i] === '`' || startsComment(sql, i);

function commentAt(sql: string, i: number): Token | undefined {
  if (!startsComment(sql, i)) return undefined;
  if (sql[i] === '-') return delimited('comment', i, scanLineComment(sql, i, 2), 2, 0);
  return delimited('comment', i, scanBlockComment(sql, i, false), 2, 2);
}

function quotedAt(sql: string, i: number): Token | undefined {
  const c = sql[i];
  const blob = (c === 'x' || c === 'X') && sql[i + 1] === "'" ? 1 : 0;
  if (c === "'" || blob) {
    return delimited('string', i, scanQuoted(sql, i + blob, "'", false), blob + 1, 1);
  }
  if (c === '"' || c === '`') return delimited('quoted', i, scanQuoted(sql, i, c, false), 1, 1);
  if (c === '[') return delimited('quoted', i, scanUntil(sql, i + 1, ']'), 1, 1);
  return undefined;
}

/**
 * Splits an SQLite query into tokens that cover it end to end. Like the
 * other tokenizers it never throws.
 */
export function tokenizeSqlite(sql: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const token = commentAt(sql, i) ?? quotedAt(sql, i) ?? plainAt(sql, i, endsOperator);
    tokens.push(token);
    i = token.end;
  }
  return tokens;
}
