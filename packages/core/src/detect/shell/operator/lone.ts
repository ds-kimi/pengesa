import type { Candidate } from '../../candidates.ts';
import type { ShellToken } from '../reader.ts';

/** Operators of one character after which a word is a command, or a file. */
const OPERATORS = new Set([';', '&', '|', '`', '<', '>', '\n']);

/** True when a client sent an operator as a whole value. */
export function sendsOperator(candidates: readonly Candidate[]): boolean {
  return candidates.some(({ text }) => OPERATORS.has(text));
}

/**
 * A value of one character is not matched on its own: it would be found in
 * every operator the developer wrote. With a second value right after it, it
 * is the client's: `;` and `reboot` in `ping ${count} ${host}` start a
 * program, and neither says anything alone.
 */
export function afterOperator(
  command: string,
  tokens: readonly ShellToken[],
  candidates: readonly Candidate[],
): Candidate | undefined {
  const texts = new Set(candidates.map(({ text }) => text));
  const words = new Set<string>();
  tokens.forEach((token, i) => {
    const operator = command.slice(token.start, token.end);
    if (token.kind !== 'syntax' || !OPERATORS.has(operator) || !texts.has(operator)) return;
    const next = tokens[i + 1]?.kind === 'space' ? tokens[i + 2] : tokens[i + 1];
    if (next?.kind === 'word') words.add(command.slice(next.start, next.end));
  });
  return words.size ? candidates.find(({ text }) => text.length > 1 && words.has(text)) : undefined;
}
