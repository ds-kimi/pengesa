import type { SqlDialect } from '../../sql/inject.ts';
import { type Lexeme, lexemesOf } from '../lex/lexemes.ts';
import { isName, isPunct, isWord, queryScope } from '../lex/scope.ts';
import { nameAfter, readTable, type TableRef } from './name.ts';

// Words after which a table name follows.
const OPENERS: ReadonlySet<string> = new Set([
  ...['from', 'join', 'straight_join', 'into', 'update', 'using'],
]);
// Those followed by one table and no list.
const WRITES: ReadonlySet<string> = new Set(['into', 'insert', 'replace']);
const AFTER: ReadonlySet<string> = new Set(['for', 'do', 'key', 'on']);
// Words after which a comma no longer goes on with the list of tables.
const LIST_ENDS: ReadonlySet<string> = new Set(
  (
    'select set where group having window order limit offset fetch for returning values ' +
    'union intersect except'
  ).split(' '),
);
const CHANGES = ['delete', 'update', 'insert', 'merge'];

/**
 * For each piece, whether brackets that hold a write are the ones around it:
 * `WITH a AS (DELETE FROM b)`. Those of its tables, `FROM (b JOIN c ON ...)`,
 * belong to it, as they do to a query.
 */
function inWrite(lexemes: readonly Lexeme[]): boolean[] {
  const stack = [false];
  return lexemes.map((lexeme, i) => {
    if (isPunct(lexeme, '(')) {
      const tables = isWord(lexemes[i - 1], 'from') || isWord(lexemes[i - 1], 'join');
      const writes = CHANGES.some((word) => isWord(lexemes[i + 1], word));
      stack.push(writes || (tables && stack.at(-1) === true));
    } else if (isPunct(lexeme, ')') && stack.length > 1) stack.pop();
    return stack.at(-1) === true;
  });
}

/** True when the word at `i` is followed by a table. */
function opensTable(lexemes: readonly Lexeme[], i: number, deletes: boolean): boolean {
  const opener = lexemes[i];
  // MySQL leaves out the INTO of `INSERT invoices ...`.
  if (i === 0 && (isWord(opener, 'insert') || isWord(opener, 'replace'))) {
    const next = lexemes[nameAfter(lexemes, i)];
    return isName(next) && !isWord(next, 'into') && !isWord(next, 'or');
  }
  if (opener?.kind !== 'word' || !OPENERS.has(opener.text)) return false;
  const before = lexemes[i - 1]?.text ?? '';
  // `FOR UPDATE`, `DO UPDATE SET` and `ON DUPLICATE KEY UPDATE` name no table.
  if (opener.text === 'update') return !AFTER.has(before);
  // Nor does `IS DISTINCT FROM`.
  if (opener.text === 'from') return before !== 'distinct';
  // `DELETE FROM a USING b` does, `JOIN b USING (id)` does not.
  return opener.text !== 'using' || (deletes && isName(lexemes[i + 1]));
}

/**
 * Every table named after FROM, JOIN, INTO, UPDATE or the USING of a DELETE,
 * at any depth, with those that follow a comma (`FROM a JOIN b ON x, c`).
 * Returns `derived: true` when a parenthesis stands where a table was
 * expected: a subquery or a derived table.
 */
export function tableRefs(lexemes: readonly Lexeme[]): { refs: TableRef[]; derived: boolean } {
  const refs: TableRef[] = [];
  const inQuery = queryScope(lexemes);
  const written = inWrite(lexemes);
  // For each open parenthesis, whether a comma goes on with a list of tables.
  const lists = [false];
  let derived = false;
  let deletes = false;
  lexemes.forEach((lexeme, i) => {
    if (isPunct(lexeme, '(')) lists.push(false);
    else if (isPunct(lexeme, ')') && lists.length > 1) lists.pop();
    const word = lexeme.kind === 'word' ? lexeme.text : '';
    if (word === 'delete' || word === 'merge') deletes = true;
    const opens = (inQuery[i] || written[i]) && opensTable(lexemes, i, deletes);
    if (opens) lists[lists.length - 1] = !WRITES.has(word);
    else if (LIST_ENDS.has(word)) lists[lists.length - 1] = false;
    if (!opens && !(lists.at(-1) && isPunct(lexeme, ','))) return;
    let at = nameAfter(lexemes, i);
    // `FROM (invoices)` and `FROM (invoices JOIN b ON ...)` hold a name; a query does not start with one.
    while (isPunct(lexemes[at], '(')) {
      derived = true;
      at++;
    }
    const ref = readTable(lexemes, at);
    if (ref) refs.push(ref);
  });
  return { refs, derived };
}

/** Lower-case names of the tables a query names, at any depth, each once. */
export function tablesIn(sql: string, dialect: SqlDialect): string[] {
  const { refs } = tableRefs(lexemesOf(sql, dialect));
  return [...new Set(refs.map((ref) => ref.name.toLowerCase()))];
}
