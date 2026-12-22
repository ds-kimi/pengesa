import type { Candidate } from '../../candidates.ts';
import type { ShellToken } from '../reader.ts';

/** Operators of one character after which a word is a command, or a file. */
const OPERATORS = new Set([';', '&', '|', '`', '<', '>', '\n']);

/** True when a client sent an operator as a whole value. */
export function sendsOperator(candidates: readonly Candidate[]): boolean {
  return candidates.some(({ text }) => OPERATORS.has(text));
}

/**
 * The word that starts at token `at`, as the program gets it: quotes only say
 * where it ends, and `; "reboot"` runs what `; reboot` does.
 */
function wordAt(command: string, tokens: readonly ShellToken[], at: number): string {
  let word = '';
  for (let i = at; i < tokens.length; i++) {
    const { kind, start, end } = tokens[i] as ShellToken;
    const text = command.slice(start, end);
    if (kind === 'word' || kind === 'single' || kind === 'double') word += text;
    else if (kind !== 'syntax' || (text !== '"' && text !== "'")) break;
  }
  return word;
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
    words.add(wordAt(command, tokens, tokens[i + 1]?.kind === 'space' ? i + 2 : i + 1));
  });
  return words.size ? candidates.find(({ text }) => text.length > 1 && words.has(text)) : undefined;
}
