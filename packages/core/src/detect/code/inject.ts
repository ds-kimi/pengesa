import type { Candidate } from '../candidates.ts';
import { firstMatch, type SinkMatch } from '../match.ts';
import type { CodeToken } from './reader.ts';
import { tokenizeJs } from './tokenize.ts';

// A signed number is two tokens, and still only a number.
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Index of the token that contains offset `at` (binary search). */
function tokenAt(tokens: readonly CodeToken[], at: number): number {
  let lo = 0;
  let hi = tokens.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((tokens[mid] as CodeToken).end <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Why the text at `[start, end)` is more than data to the JavaScript parser. */
function structureChange(
  tokens: readonly CodeToken[],
  start: number,
  end: number,
): string | undefined {
  const token = tokens[tokenAt(tokens, start)];
  if (!token) return undefined;
  if (end > token.end) return 'value spans more than one JavaScript token';
  return token.kind === 'syntax' ? 'value holds JavaScript syntax' : undefined;
}

/**
 * Looks for a request value that appears in code about to be compiled
 * (`Function`, `vm`, `eval`) and is more than data there: it leaves the
 * string, template text, comment or regular expression it was put in, or
 * adds tokens of its own.
 *
 * A value that is one word or one number is left alone, so code taken whole
 * from the request (`return ${name}`) is not found here; docs/limits.md
 * says so.
 */
export function detectCodeInjection(
  code: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  let tokens: CodeToken[] | undefined;
  return firstMatch(code, candidates, (text, offsets) => {
    if (PLAIN_NUMBER.test(text)) return undefined;
    tokens ??= tokenizeJs(code);
    for (const start of offsets) {
      const reason = structureChange(tokens, start, start + text.length);
      if (reason) return reason;
    }
    return undefined;
  });
}
