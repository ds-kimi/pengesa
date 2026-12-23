import type { Candidate } from '../candidates.ts';
import { firstMatch, type SinkMatch } from '../match.ts';
import { inJson } from '../sql/forms.ts';
import { afterOperator, sendsOperator } from './operator/lone.ts';
import { quotedRegions } from './quoted/regions.ts';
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

/**
 * Why the text at `[start, end)` is more than text to the shell. When its
 * first character follows a backslash that is not part of it (`\$5` for
 * `$5`), the application escaped that character, and the rest decides.
 */
function structureChange(
  command: string,
  tokens: readonly ShellToken[],
  start: number,
  end: number,
): string | undefined {
  const token = tokens[tokenAt(tokens, start)];
  if (!token) return undefined;
  if (command[token.start] === '\\' && token.kind === 'syntax' && start === token.start + 1) {
    return end > token.end ? structureChange(command, tokens, token.end, end) : undefined;
  }
  if (end > token.end) return 'value spans more than one shell word';
  return token.kind === 'syntax' ? 'value holds shell syntax' : undefined;
}

/** The values, and those of more than a few characters that JSON writes another way (`curl -d '${JSON.stringify(body)}'`). */
function withJson(candidates: readonly Candidate[]): Candidate[] {
  const written = candidates.flatMap((candidate) => {
    const text = candidate.text.length > 3 ? inJson(candidate.text) : candidate.text;
    return text === candidate.text ? [] : [{ ...candidate, text }];
  });
  return [...candidates, ...written];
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
  const match = firstMatch(command, withJson(candidates), (text, offsets) => {
    tokens ??= tokenizeShell(command);
    // Two places the application wrote cannot overlap, so what overlaps a
    // whole quoted value is part of it, or a chance match beside it.
    const quoted = quotedRegions(command, tokens, text);
    let next = 0;
    for (const start of offsets) {
      const end = start + text.length;
      while ((quoted[next]?.end ?? end) <= start) next++;
      if ((quoted[next]?.start ?? end) < end) continue;
      const reason = structureChange(command, tokens, start, end);
      if (reason) return reason;
    }
    return undefined;
  });
  if (match || !sendsOperator(candidates)) return match;
  const candidate = afterOperator(command, tokens ?? tokenizeShell(command), candidates);
  return candidate && { reason: 'value follows an operator that is a value too', candidate };
}
