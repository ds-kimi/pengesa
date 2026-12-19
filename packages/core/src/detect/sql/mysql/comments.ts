import { scanBlockComment, scanLineComment } from '../scan/comments.ts';
import { delimited, plain, type Token } from '../token.ts';

// MySQL comments: `# ...`, `-- ...` only when whitespace or a control
// character follows the dashes (`1--1` is arithmetic), and `/* ... *\/`
// without nesting. https://dev.mysql.com/doc/refman/8.4/en/comments.html

const CONDITIONAL = /\/\*M?!\d*/y;

function dashComment(sql: string, i: number): boolean {
  if (sql[i] !== '-' || sql[i + 1] !== '-') return false;
  const after = sql.charCodeAt(i + 2);
  return Number.isNaN(after) || after <= 32 || after === 127;
}

export function startsComment(sql: string, i: number): boolean {
  return sql[i] === '#' || (sql[i] === '/' && sql[i + 1] === '*') || dashComment(sql, i);
}

/**
 * The opener of a conditional comment at `i`, as a token of its own. The
 * server runs what `/*!50000 ... *\/` and MariaDB's `/*M! ... *\/` hold, so
 * the content is read as code and the opener and closer as operators. A
 * version number that would make this server skip the content is not
 * trusted: the check does not know the server version.
 */
function conditionalAt(sql: string, i: number): Token | undefined {
  CONDITIONAL.lastIndex = i;
  const opener = CONDITIONAL.exec(sql)?.[0];
  return opener ? plain('operator', i, i + opener.length) : undefined;
}

export function commentAt(sql: string, i: number): Token | undefined {
  if (!startsComment(sql, i)) return undefined;
  if (sql[i] === '#') return delimited('comment', i, scanLineComment(sql, i, 1), 1, 0);
  if (sql[i] === '-') return delimited('comment', i, scanLineComment(sql, i, 2), 2, 0);
  return conditionalAt(sql, i) ?? delimited('comment', i, scanBlockComment(sql, i, false), 2, 2);
}
