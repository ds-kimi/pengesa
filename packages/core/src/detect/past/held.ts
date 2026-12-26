import type { UserValue } from '../../request/body/types.ts';
import { ALONE, isInert } from '../match.ts';
import { hostPattern } from './hosts.ts';
import { readableText } from './open/base64.ts';
import { markOf, NAMES, piecesOf, WRITTEN } from './pieces.ts';
import { EACH, type Late, type PastValues, type Standing, valueAt } from './values.ts';

/** Trimmed texts next to which a word can matter: what ends in a quote or is an operator, a step up. */
const JOINS: Record<Standing, RegExp> = {
  written: /['"`]$|^[;&|<>]?$/,
  names: /\.\./,
  host: /^/,
};

/**
 * The part of a text that is still in a path once its `..` are applied, and
 * once a URL parser cut it at `?` or `#`. Empty when the two do not agree.
 */
function nameIn(text: string): string {
  if (/^\s*file:/i.test(text)) return '';
  const climbs = text.lastIndexOf('..');
  const end = text.search(/[?#]/);
  if (end < 0) return climbs < 0 ? text : text.slice(climbs + 2);
  return end < climbs ? '' : text.slice(climbs < 0 ? 0 : climbs + 2, end);
}

function namesOf(past: PastValues): Uint32Array {
  if (!past.names) {
    past.names = new Uint32Array(past.texts.length);
    for (let at = 0; at < past.names.length; at++) {
      past.names[at] = markOf(nameIn(past.texts[at] as string), NAMES);
    }
  }
  return past.names;
}

/** Tells for a place in `past.texts` whether the argument may hold that text. */
function matcher(past: PastValues, argument: string, how: Standing): (at: number) => boolean {
  if (how === 'host') {
    const host = hostPattern(argument);
    return (at) => host.test(past.texts[at] as string);
  }
  const breaks = how === 'names' ? NAMES : WRITTEN;
  const pieces = piecesOf(argument);
  const marks = how === 'names' ? namesOf(past) : past.marks;
  return (at) => {
    const mark = marks[at] as number;
    if (!mark) return true;
    if (!pieces.table[mark >>> pieces.shift]) return false;
    const text = past.texts[at] as string;
    return markOf(how === 'names' ? nameIn(text) : text, breaks, pieces) >= 0;
  };
}

/** True for a value that does nothing alone: one word, and base64 of nothing. */
function isWord(value: string): boolean {
  return isInert(value) && !ALONE.test(value) && !readableText(value);
}

/**
 * The values that `argument` may hold in one of their forms, each text once.
 * A single word matters only next to another value that makes it matter, so
 * without one the words are left out: the query of an import holds thousands
 * of its numbers. Undefined when there was no time to look at all of them.
 */
export function valuesIn(
  past: PastValues,
  argument: string,
  how: Standing,
  late: Late,
): UserValue[] | undefined {
  const mayHold = matcher(past, argument, how);
  const found = new Map<string, UserValue>();
  let joined = false;
  for (let at = 0; at < past.texts.length; at++) {
    if (at % EACH === 0 && late()) return undefined;
    if (!mayHold(at)) continue;
    let value = past.from[at] as UserValue | number;
    if (typeof value === 'number') {
      const text = past.texts[at] as string;
      if (found.has(text)) continue;
      value = valueAt(past, text, value);
      // Its forms are kept by it: the next call finds the same one.
      past.from[at] = value;
    }
    joined ||= JOINS[how].test((past.texts[at] as string).trim());
    if (!found.has(value.value)) found.set(value.value, value);
  }
  const all = [...found.values()];
  const values = all.filter(({ value }) => !isWord(value));
  return joined ? [...values, ...all.filter(({ value }) => isWord(value))] : values;
}
