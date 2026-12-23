import type { Lexeme } from './params.ts';

/** True for a bare or quoted name. */
export function isName(lexeme: Lexeme | undefined): boolean {
  return lexeme?.kind === 'word' || lexeme?.kind === 'name';
}

/** True for the bare word `word`, whatever its case in the query. */
export function isWord(lexeme: Lexeme | undefined, word: string): boolean {
  return lexeme?.kind === 'word' && lexeme.text === word;
}

/** True for the punctuation `char`, not a string that holds it. */
export function isPunct(lexeme: Lexeme | undefined, char: string): boolean {
  return lexeme?.kind === 'punct' && lexeme.text === char;
}

/**
 * For each piece, whether it sits in a query rather than in the arguments
 * of a function: `EXTRACT(YEAR FROM day)` names no table, and the brackets
 * of `FROM (a JOIN b ON ...)` hold some.
 */
export function queryScope(lexemes: readonly Lexeme[]): boolean[] {
  const stack: boolean[] = [true];
  return lexemes.map((lexeme, i) => {
    if (isPunct(lexeme, '(')) {
      const next = lexemes[i + 1];
      const tables = isWord(lexemes[i - 1], 'from') || isWord(lexemes[i - 1], 'join');
      const inner = tables && stack[stack.length - 1] === true;
      stack.push(inner || isWord(next, 'select') || isWord(next, 'with'));
    } else if (isPunct(lexeme, ')') && stack.length > 1) stack.pop();
    return stack[stack.length - 1] === true;
  });
}
