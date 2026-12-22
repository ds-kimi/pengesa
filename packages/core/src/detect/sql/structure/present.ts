import type { Candidate } from '../../candidates.ts';
import { untouchedRun, writtenForms } from '../forms.ts';
import { endsInQuote } from './between.ts';

const HARMLESS = /^[A-Za-z0-9_]+$/;

interface Written {
  candidate: Candidate;
  probe: string;
  forms: string[];
}

/** The candidates that a query can be compared with, and how each may be written in it. */
interface Prepared {
  written: readonly Written[];
  /** True when some value may have swallowed the quote after it. */
  moved: boolean;
}

/** A candidate the query holds, in the forms it holds. */
export interface Present {
  candidate: Candidate;
  forms: string[];
}

// Neither the escaped forms nor which candidates are harmless depend on the
// query, and an ORM sends dozens of queries per request against one list.
const prepared = new WeakMap<readonly Candidate[], Prepared>();

/**
 * True for values that can only ever be part of one word or number. A value
 * of one character is left out too: it would match every quote or operator
 * the developer wrote. A lone backslash is the exception, because it has no
 * business in a query at all.
 */
function cannotInject(text: string): boolean {
  return (text.length < 2 && text !== '\\') || HARMLESS.test(text);
}

/** What `candidates` holds for any query, worked out once for each list. */
export function prepare(candidates: readonly Candidate[]): Prepared {
  let known = prepared.get(candidates);
  if (!known) {
    const written = candidates
      .filter(({ text }) => !cannotInject(text))
      .map((candidate) => ({
        candidate,
        probe: untouchedRun(candidate.text),
        forms: writtenForms(candidate.text),
      }));
    known = { written, moved: candidates.some(endsInQuote) };
    prepared.set(candidates, known);
  }
  return known;
}

/** The candidates that `sql` holds, in the order they were given. */
export function presentIn(sql: string, { written }: Prepared): Present[] {
  const present: Present[] = [];
  for (const { candidate, probe, forms } of written) {
    if (!sql.includes(probe)) continue;
    const held = forms.filter((form) => sql.includes(form));
    if (held.length) present.push({ candidate, forms: held });
  }
  return present;
}
