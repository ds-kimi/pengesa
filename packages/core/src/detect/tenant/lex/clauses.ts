import type { Lexeme } from './params.ts';
import { isPunct, isWord } from './scope.ts';

/** A WHERE clause, or the ON clause of one join. */
export interface Clause {
  lexemes: Lexeme[];
  /**
   * The tables whose rows the clause removes: those named from the first
   * index up to the second. The ON of an outer join leaves the side that is
   * kept whole as it is: every row of `a` comes back from
   * `a LEFT JOIN b ON a.tenant_id = 1`.
   */
  filters: readonly [from: number, to: number];
}

/** A join whose ON clause has not come yet. */
interface Join {
  at: number;
  kind: string;
}

// Words that end a WHERE or ON clause at its own depth.
const ENDS: ReadonlySet<string> = new Set(
  (
    'where on group order limit returning having window offset for into union intersect except ' +
    'join inner left right full cross natural using fetch set straight_join'
  ).split(' '),
);

/** `LOCK IN SHARE MODE`, which older MySQL has for `FOR SHARE`: `lock` alone may be a column. */
function isShareLock(lexemes: readonly Lexeme[], i: number): boolean {
  return ['lock', 'in', 'share', 'mode'].every((word, n) => isWord(lexemes[i + n], word));
}

/** The word that ends a clause at `i`: not `LEFT(name, 1)`, nor the column `i.offset`. */
function endAt(lexemes: readonly Lexeme[], i: number): string | undefined {
  const lexeme = lexemes[i];
  if (isWord(lexeme, 'lock') && isShareLock(lexemes, i)) return 'lock';
  if (lexeme?.kind !== 'word' || !ENDS.has(lexeme.text) || isPunct(lexemes[i - 1], '.'))
    return undefined;
  const call = (lexeme.text === 'left' || lexeme.text === 'right') && isPunct(lexemes[i + 1], '(');
  return call ? undefined : lexeme.text;
}

const EVERY = [0, Number.POSITIVE_INFINITY] as const;

/** `left`, `right`, `full`, `cross` or `natural`; `inner` for a plain join. */
function joinKind(lexemes: readonly Lexeme[], at: number): string {
  const before = lexemes[isWord(lexemes[at - 1], 'outer') ? at - 2 : at - 1];
  const outer = ['left', 'right', 'full', 'cross', 'natural'];
  return before?.kind === 'word' && outer.includes(before.text) ? before.text : 'inner';
}

function filteredBy({ at, kind }: Join, on: number): Clause['filters'] {
  if (kind === 'left') return [at, on];
  if (kind === 'right') return [0, at];
  return kind === 'full' ? [0, 0] : EVERY;
}

/**
 * The WHERE clause and the ON clauses of a statement, at the top level only.
 * An ON belongs to the last join that has none yet: `a JOIN b JOIN c ON x ON y`.
 */
export function clausesOf(lexemes: readonly Lexeme[]): Clause[] {
  const out: Clause[] = [];
  const joins: Join[] = [];
  let current: Clause | undefined;
  let depth = 0;
  for (const [i, lexeme] of lexemes.entries()) {
    if (isPunct(lexeme, '(')) depth++;
    else if (isPunct(lexeme, ')')) depth--;
    const word = depth === 0 ? endAt(lexemes, i) : undefined;
    if (!word) {
      current?.lexemes.push(lexeme);
      continue;
    }
    current = undefined;
    if (word === 'join' || word === 'straight_join') {
      const kind = joinKind(lexemes, i);
      if (kind !== 'cross' && kind !== 'natural') joins.push({ at: i, kind });
    }
    const join = word === 'on' || word === 'using' ? joins.pop() : undefined;
    if (word === 'where') current = { lexemes: [], filters: EVERY };
    else if (word === 'on' && join) current = { lexemes: [], filters: filteredBy(join, i) };
    if (current) out.push(current);
  }
  return out;
}
