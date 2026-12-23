import type { UserValue } from '../../request/body/types.ts';
import { type Glance, glance, HAS } from './open/glance.ts';
import { openedTexts, plainTexts } from './open/opened.ts';
import { lowered, markOf, WRITTEN } from './pieces.ts';
import { pathIn, type Tree } from './read/tree.ts';

/** How a value stands in the argument of a call: written into it, as names of a path, or as its host. */
export type Standing = 'written' | 'names' | 'host';

/** True once no more time is to be spent. */
export type Late = () => boolean;

/** The values of a large request, ready to be compared with one argument after the other. */
export interface PastValues {
  /** What each value can be read as, itself included. */
  texts: string[];
  /** By place in `texts`, the mark of each, and as names of a path once that is asked for. */
  marks: number[];
  names?: Uint32Array;
  /** The value each text came from, or where in `tree` it stands. */
  from: Array<UserValue | number>;
  tree: Tree;
  /** Values that take work to read, until `openClosed` has done it. */
  closed: UserValue[];
  fieldNames: Set<string>;
  /** False when some values were left out for lack of time. */
  whole: boolean;
}

/** Values between two looks at the clock. */
export const EACH = 256;

export function newPast(): PastValues {
  return {
    texts: [],
    marks: [],
    from: [],
    tree: { labels: [''], up: [0] },
    closed: [],
    fieldNames: new Set(),
    whole: true,
  };
}

const seen: Glance = { mark: 0, flags: 0 };

/** Adds a value; `from` is the value itself, or where in the tree it stands. */
export function addValue(
  past: PastValues,
  text: string,
  from: UserValue | number,
  isName = false,
): void {
  // The rows of an import all have the same field names.
  if (!text || (isName && past.fieldNames.size === past.fieldNames.add(text).size)) return;
  glance(text, seen);
  const { mark, flags } = seen;
  const texts = plainTexts(text, flags);
  if (texts?.length === 1 && !(flags & HAS.wide)) {
    past.texts.push(text);
    past.marks.push(mark);
    past.from.push(from);
    return;
  }
  const value = typeof from === 'number' ? valueAt(past, text, from) : from;
  if (texts) addTexts(past, value, texts);
  else past.closed.push(value);
}

function addTexts(past: PastValues, value: UserValue, texts: readonly string[]): void {
  for (const one of texts) {
    if (!one) continue;
    const text = lowered(one);
    past.texts.push(text);
    past.marks.push(markOf(text, WRITTEN));
    past.from.push(value);
  }
}

export function valueAt({ tree }: PastValues, value: string, at: number): UserValue {
  return { source: 'body', key: pathIn(tree, at), value };
}

/**
 * Opens the values that take work, as far as there is time. They come last,
 * so that a thousand of them do not hide one that takes none.
 */
export function openClosed(past: PastValues, late: Late): void {
  for (const value of past.closed) {
    if (late()) {
      past.whole = false;
      break;
    }
    addTexts(past, value, openedTexts(value.value));
  }
  past.closed = [];
}
