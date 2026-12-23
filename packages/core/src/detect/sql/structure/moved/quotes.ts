import type { Candidate } from '../../../candidates.ts';
import type { Token } from '../../token.ts';

/** True when a value may have swallowed the quote after it. */
export function endsInQuote({ text }: Candidate): boolean {
  const last = text.at(-1);
  return last === "'" || last === '"' || last === '`';
}

export function isLoneQuote(candidate: Candidate): boolean {
  return candidate.text.length === 1 && endsInQuote(candidate);
}

/** True when a string holds its own quote doubled: escaped, or a delimiter it swallowed. */
export function holdsPair(sql: string, token: Token): boolean {
  const quote = sql[token.innerStart - 1] ?? '';
  return sql.slice(token.innerStart, token.innerEnd).includes(quote + quote);
}
