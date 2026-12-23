import type { Candidate } from '../../candidates.ts';
import { inJson } from '../../sql/forms.ts';
import type { ShellToken } from '../reader.ts';

/** The values of more than a few characters that JSON writes another way (`curl -d '${JSON.stringify(body)}'`). */
export function writtenAsJson(candidates: readonly Candidate[]): Candidate[] {
  return candidates.flatMap((candidate) => {
    const text = candidate.text.length > 3 ? inJson(candidate.text) : candidate.text;
    return text === candidate.text ? [] : [{ ...candidate, text }];
  });
}

/**
 * True when all from the token `at` to `end` is text of a double-quoted word
 * and backslashes. In `git commit -m ${JSON.stringify(message)}` the escapes
 * of JSON are those of the shell, and `fix the "save" button` is one word.
 */
export function staysEscaped(
  command: string,
  tokens: readonly ShellToken[],
  at: number,
  end: number,
): boolean {
  let quoted = false;
  for (let i = at; i < tokens.length; i++) {
    const { kind, start } = tokens[i] as ShellToken;
    if (start >= end) break;
    if (kind === 'double') quoted = true;
    else if (kind !== 'syntax' || command[start] !== '\\') return false;
  }
  return quoted;
}
