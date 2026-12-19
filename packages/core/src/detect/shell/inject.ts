import type { Candidate } from '../candidates.ts';
import { firstMatch, type SinkMatch } from '../match.ts';
import type { ShellToken } from './reader.ts';
import { tokenizeShell } from './tokenize.ts';

/** Index of the token that contains offset `at` (binary search). */
function tokenAt(tokens: readonly ShellToken[], at: number): number {
  let lo = 0;
  let hi = tokens.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((tokens[mid] as ShellToken).end <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Why the text at `[start, end)` is more than text to the shell. */
function structureChange(
  tokens: readonly ShellToken[],
  start: number,
  end: number,
): string | undefined {
  const token = tokens[tokenAt(tokens, start)];
  if (!token) return undefined;
  if (end > token.end) return 'value spans more than one shell word';
  return token.kind === 'syntax' ? 'value holds shell syntax' : undefined;
}

/**
 * Looks for a request value that appears in a command line run through a
 * shell (`child_process.exec`, `spawn` with `shell: true`) and is more than
 * one piece of text there: it holds an operator, a quote, an expansion or
 * whitespace outside quotes.
 *
 * It reads POSIX `sh` syntax. A value that is a single plain word is left
 * alone, so an option smuggled in as `-rf` or a whole command taken from the
 * request is not found here; docs/limits.md says so.
 */
export function detectShellInjection(
  command: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  let tokens: ShellToken[] | undefined;
  return firstMatch(command, candidates, (text, offsets) => {
    tokens ??= tokenizeShell(command);
    for (const start of offsets) {
      const reason = structureChange(tokens, start, start + text.length);
      if (reason) return reason;
    }
    return undefined;
  });
}
