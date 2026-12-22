import type { SqlDialect } from '../sql/inject.ts';
import { type Lexeme, lexemesOf } from './lex/lexemes.ts';
import { isName, isPunct, isWord, queryScope } from './lex/scope.ts';

/** A table a statement reads or writes, with the alias it goes by there. */
export interface TableRef {
  name: string;
  alias: string | undefined;
  /** Index of the name in the statement, to tell the two sides of a join. */
  at: number;
}

// Words after which a table name follows.
const OPENERS: ReadonlySet<string> = new Set([
  ...['from', 'join', 'straight_join', 'into', 'update', 'using'],
]);
const AFTER: ReadonlySet<string> = new Set(['for', 'do', 'key', 'on']);
// Words after which a comma no longer goes on with the list of tables.
const LIST_ENDS: ReadonlySet<string> = new Set(
  (
    'select set where group having window order limit offset fetch for returning values ' +
    'union intersect except'
  ).split(' '),
);
// Words that may sit between an opener and the name.
const SKIPPED: ReadonlySet<string> = new Set(['only', 'ignore', 'low_priority', 'lateral']);
// Words that end a table reference instead of being its alias.
const CLAUSE: ReadonlySet<string> = new Set(
  (
    'where join inner left right full cross natural on using group order limit set returning ' +
    'having window union values value offset for outer fetch intersect except straight_join ' +
    'select default partition tablesample indexed not as'
  ).split(' '),
);

function isClause(lexeme: Lexeme | undefined): boolean {
  return lexeme?.kind === 'word' && CLAUSE.has(lexeme.text);
}

/** Reads `schema.table AS alias` from `at`; the table is the last part of its name. */
function readTable(lexemes: readonly Lexeme[], at: number): TableRef | undefined {
  if (!isName(lexemes[at]) || isClause(lexemes[at])) return undefined;
  let i = at;
  while (isPunct(lexemes[i + 1], '.') && isName(lexemes[i + 2])) i += 2;
  const next = lexemes[isWord(lexemes[i + 1], 'as') ? i + 2 : i + 1];
  const alias = isName(next) && !isClause(next) ? next?.text : undefined;
  return { name: lexemes[i]?.text ?? '', alias, at };
}

/** True when the word at `i` is followed by a table. */
function opensTable(lexemes: readonly Lexeme[], i: number, deletes: boolean): boolean {
  const opener = lexemes[i];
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
  // For each open parenthesis, whether a comma goes on with a list of tables.
  const lists = [false];
  let derived = false;
  let deletes = false;
  lexemes.forEach((lexeme, i) => {
    if (isPunct(lexeme, '(')) lists.push(false);
    else if (isPunct(lexeme, ')') && lists.length > 1) lists.pop();
    const word = lexeme.kind === 'word' ? lexeme.text : '';
    if (word === 'delete' || word === 'merge') deletes = true;
    const opens = inQuery[i] && opensTable(lexemes, i, deletes);
    if (opens) lists[lists.length - 1] = word !== 'into';
    else if (LIST_ENDS.has(word)) lists[lists.length - 1] = false;
    if (!opens && !(lists.at(-1) && isPunct(lexeme, ','))) return;
    let at = i + 1;
    while (lexemes[at]?.kind === 'word' && SKIPPED.has(lexemes[at]?.text ?? '')) at++;
    if (isPunct(lexemes[at], '(')) derived = true;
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
