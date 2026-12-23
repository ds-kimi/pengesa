import type { Lexeme } from '../lex/lexemes.ts';
import { isName, isPunct, isWord } from '../lex/scope.ts';

/** A table a statement reads or writes, with the alias it goes by there. */
export interface TableRef {
  name: string;
  /** The name as written, with its schema when it has one: `sales.invoices`. */
  path: string;
  alias: string | undefined;
  /** Index of the name in the statement, to tell the two sides of a join. */
  at: number;
}

// Words that may sit between an opener and the name.
const SKIPPED: ReadonlySet<string> = new Set(
  'only ignore low_priority high_priority delayed lateral'.split(' '),
);
// `FROM t FORCE INDEX (i)` in MySQL: a hint, not an alias.
const HINTS: ReadonlySet<string> = new Set(['use', 'force', 'ignore']);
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
export function readTable(lexemes: readonly Lexeme[], at: number): TableRef | undefined {
  if (!isName(lexemes[at]) || isClause(lexemes[at])) return undefined;
  let i = at;
  while (isPunct(lexemes[i + 1], '.') && isName(lexemes[i + 2])) i += 2;
  const next = lexemes[isWord(lexemes[i + 1], 'as') ? i + 2 : i + 1];
  const hint = HINTS.has(next?.text ?? '') && ['index', 'key'].includes(lexemes[i + 2]?.text ?? '');
  const alias = isName(next) && !isClause(next) && !hint ? next?.text : undefined;
  const path = lexemes.slice(at, i + 1).map(({ text }) => text);
  return { name: path.at(-1) ?? '', path: path.join(''), alias, at };
}

/**
 * True when a list of the configuration names the table. `sales.invoices`
 * there stands for that table only, and for `invoices` in a query that does
 * not say its schema: the check cannot know the search path, so it looks.
 */
export function isListed(list: readonly string[], { name, path }: TableRef): boolean {
  return list.some(
    (entry) => `.${path}`.endsWith(`.${entry}`) || (path === name && entry.endsWith(`.${name}`)),
  );
}

/** Where the name after the opener at `i` stands: past `ONLY`, and `OR IGNORE` of SQLite. */
export function nameAfter(lexemes: readonly Lexeme[], i: number): number {
  let at = isWord(lexemes[i], 'update') && isWord(lexemes[i + 1], 'or') ? i + 3 : i + 1;
  while (lexemes[at]?.kind === 'word' && SKIPPED.has(lexemes[at]?.text ?? '')) at++;
  return at;
}
