import type { Token } from '../token.ts';
import { tokenAt } from './occurrence.ts';

/** Occurrences looked at one by one in one token, and characters before its end where that starts again. */
const IN_TOKEN = 256;
const NEAR_END = 64;

/**
 * Skips the middle of a token that holds a text again and again. Only its
 * edges can be a place where the text got out, and a client that fills a
 * long string with harmless copies must not use up the places looked at.
 */
export function skipper(tokens: readonly Token[], length: number): (offset: number) => number {
  let current: Token | undefined;
  let seen = 0;
  return (offset) => {
    if (!current || offset >= current.end) {
      current = tokens[tokenAt(tokens, offset)] as Token;
      seen = 0;
    }
    seen++;
    return seen < IN_TOKEN ? 0 : current.end - length - NEAR_END;
  };
}
