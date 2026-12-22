import type { Candidate } from '../../candidates.ts';
import type { Token } from '../token.ts';

const isQuoted = (token: Token | undefined) =>
  token?.closed === true && (token.kind === 'string' || token.kind === 'quoted');

/** True when a string holds its own quote doubled: escaped, or a delimiter it swallowed. */
function holdsPair(sql: string, token: Token): boolean {
  const quote = sql[token.innerStart - 1] ?? '';
  return sql.slice(token.innerStart, token.innerEnd).includes(quote + quote);
}

/**
 * The value that stands bare between two strings, touching both. Nothing in
 * it is more than one token, so on its own it is let through; what put it
 * there is another value, whose last character is a quote. With `'`, `-` and
 * `'` in `a='${x}' AND b='${y}' AND c='${z}'`, MySQL reads
 * `a = ('...' - '...')`, which is `a = 0` and true for every text.
 */
export function betweenStrings(
  sql: string,
  tokens: readonly Token[],
  candidates: readonly Candidate[],
): Candidate | undefined {
  const texts = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const left = tokens[i] as Token;
    if (!isQuoted(left) || !holdsPair(sql, left)) continue;
    let next = i + 1;
    // A value of one token, with the blanks it was sent with.
    while (next < tokens.length && next < i + 4 && !isQuoted(tokens[next])) next++;
    if (next > i + 1 && isQuoted(tokens[next])) texts.add(sql.slice(left.end, tokens[next]?.start));
  }
  if (!texts.size) return undefined;
  return candidates.find(({ text }) => text.trim() !== '' && texts.has(text));
}

/** True when a value may have swallowed the quote after it. */
export function endsInQuote({ text }: Candidate): boolean {
  const last = text.at(-1);
  return last === "'" || last === '"' || last === '`';
}
