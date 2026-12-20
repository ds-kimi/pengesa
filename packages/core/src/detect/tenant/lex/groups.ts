import type { Lexeme } from './params.ts';
import { isPunct } from './scope.ts';

/**
 * Splits `lexemes` at each top-level piece `at` says is a separator. The
 * parenthesis depth is counted so a separator inside a group is kept.
 */
export function splitTop(
  lexemes: readonly Lexeme[],
  at: (lexeme: Lexeme, i: number) => boolean,
): Lexeme[][] {
  const parts: Lexeme[][] = [[]];
  let depth = 0;
  lexemes.forEach((lexeme, i) => {
    if (isPunct(lexeme, '(')) depth++;
    else if (isPunct(lexeme, ')')) depth--;
    if (depth === 0 && at(lexeme, i)) parts.push([]);
    else parts[parts.length - 1]?.push(lexeme);
  });
  return parts;
}

/** Index of the `)` that closes the `(` at `start`, or -1 when it is not closed. */
export function groupEnd(lexemes: readonly Lexeme[], start: number): number {
  let depth = 0;
  for (let i = start; i < lexemes.length; i++) {
    if (isPunct(lexemes[i], '(')) depth++;
    else if (isPunct(lexemes[i], ')')) depth--;
    if (depth === 0) return i;
  }
  return -1;
}

/** True when `lexemes` is one parenthesised group, `( ... )`, and nothing else. */
export function wrapped(lexemes: readonly Lexeme[]): boolean {
  return isPunct(lexemes[0], '(') && groupEnd(lexemes, 0) === lexemes.length - 1;
}
