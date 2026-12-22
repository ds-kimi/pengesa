import type { SqlDialect } from '../sql/inject.ts';
import { type Lexeme, lexemesOf } from './lex/lexemes.ts';
import { isName, isPunct, isWord, queryScope } from './lex/scope.ts';

/** A table a statement reads or writes, with the alias it goes by there. */
export interface TableRef {
  name: string;
  alias: string | undefined;
}

// Words after which a table name follows.
const OPENERS: ReadonlySet<string> = new Set(['from', 'join', 'into', 'update']);
const AFTER: ReadonlySet<string> = new Set(['for', 'do', 'key']);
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

/** Reads `schema.table` from `at`; the table is the last part. */
function readName(lexemes: readonly Lexeme[], at: number): { name: string; next: number } {
  let i = at;
  let name = lexemes[i]?.text ?? '';
  while (isPunct(lexemes[i + 1], '.') && isName(lexemes[i + 2])) {
    i += 2;
    name = lexemes[i]?.text ?? name;
  }
  return { name, next: i + 1 };
}

/** The optional `AS alias` or bare alias after a table name. */
function readAlias(
  lexemes: readonly Lexeme[],
  at: number,
): { alias?: string | undefined; next: number } {
  const hasAs = isWord(lexemes[at], 'as');
  const i = hasAs ? at + 1 : at;
  const candidate = lexemes[i];
  if (!isName(candidate) || isClause(candidate)) return { next: at };
  return { alias: candidate?.text, next: i + 1 };
}

/**
 * Every table named after FROM, JOIN, INTO or UPDATE, at any depth, with the
 * tables of a comma list (`FROM a, b`). Returns `derived: true` when one of
 * those words is followed by a parenthesis: a subquery or a derived table.
 */
export function tableRefs(lexemes: readonly Lexeme[]): { refs: TableRef[]; derived: boolean } {
  const refs: TableRef[] = [];
  const inQuery = queryScope(lexemes);
  let derived = false;
  for (let i = 0; i < lexemes.length; i++) {
    const opener = lexemes[i];
    if (opener?.kind !== 'word' || !OPENERS.has(opener.text) || !inQuery[i]) continue;
    // `FOR UPDATE`, `DO UPDATE SET` and `ON DUPLICATE KEY UPDATE` name no table.
    if (opener.text === 'update' && AFTER.has(lexemes[i - 1]?.text ?? '')) continue;
    let at = i + 1;
    while (lexemes[at]?.kind === 'word' && SKIPPED.has(lexemes[at]?.text ?? '')) at++;
    for (;;) {
      if (isPunct(lexemes[at], '(')) derived = true;
      if (!isName(lexemes[at]) || isClause(lexemes[at])) break;
      const { name, next } = readName(lexemes, at);
      const { alias, next: after } = readAlias(lexemes, next);
      refs.push({ name, alias });
      if (opener.text !== 'from' || !isPunct(lexemes[after], ',')) break;
      at = after + 1;
    }
  }
  return { refs, derived };
}

/** Lower-case names of the tables a query names, at any depth, each once. */
export function tablesIn(sql: string, dialect: SqlDialect): string[] {
  const { refs } = tableRefs(lexemesOf(sql, dialect));
  return [...new Set(refs.map((ref) => ref.name.toLowerCase()))];
}
