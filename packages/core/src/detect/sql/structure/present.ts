import type { Candidate } from '../../candidates.ts';
import type { Finder } from '../../occurrences/finder.ts';
import { untouchedRun, writtenForms } from '../forms.ts';
import { endsInQuote } from './moved/quotes.ts';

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
// query, and an ORM sends dozens of queries per request against one list. A
// job that marks rows one by one has another list for each, of the same
// candidates, so the forms are kept for each candidate as well.
const prepared = new WeakMap<readonly Candidate[], Prepared>();
const known = new WeakMap<Candidate, Written>();

/**
 * True for values that can only ever be part of one word or number. A value
 * of one character is left out too: it would match every quote or operator
 * the developer wrote. A lone backslash is the exception, because it has no
 * business in a query at all, and so is `#`: where it is more than an
 * operator it starts a MySQL comment, and drops the rest of the query.
 */
function cannotInject(text: string): boolean {
  return (text.length < 2 && text !== '\\' && text !== '#') || HARMLESS.test(text);
}

function writtenOf(candidate: Candidate): Written {
  let written = known.get(candidate);
  if (!written) {
    const { text } = candidate;
    written = { candidate, probe: untouchedRun(text), forms: writtenForms(text) };
    known.set(candidate, written);
  }
  return written;
}

/** What `candidates` holds for any query, worked out once for each list. */
export function prepare(candidates: readonly Candidate[]): Prepared {
  let ready = prepared.get(candidates);
  if (!ready) {
    const written = candidates.filter(({ text }) => !cannotInject(text)).map(writtenOf);
    ready = { written, moved: candidates.some(endsInQuote) };
    prepared.set(candidates, ready);
  }
  return ready;
}

/** The candidates that a query holds, in the order they were given. */
export function presentIn(find: Finder, { written }: Prepared): Present[] {
  const present: Present[] = [];
  for (const { candidate, probe, forms } of written) {
    if (find(probe) < 0) continue;
    const held = forms.filter((form) => find(form) >= 0);
    if (held.length) present.push({ candidate, forms: held });
  }
  return present;
}
