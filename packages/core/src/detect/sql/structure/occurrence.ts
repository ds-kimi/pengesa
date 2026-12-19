import type { Token } from '../token.ts';
import { breaksOut } from './escapes.ts';

/** Index of the token that contains offset `at` (binary search). */
export function tokenAt(tokens: readonly Token[], at: number): number {
  let lo = 0;
  let hi = tokens.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((tokens[mid] as Token).end <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Why a value that sits in one delimited token is still an injection. */
function insideDelimited(
  sql: string,
  token: Token,
  start: number,
  end: number,
): string | undefined {
  if (start >= token.innerStart && end <= token.innerEnd) return breaksOut(sql, token, start, end);
  const whole = start === token.start && end === token.end && token.closed;
  if (whole && token.kind !== 'comment') return undefined;
  if (token.kind === 'comment') return 'value starts or ends an SQL comment';
  return 'value opens or closes a quoted SQL string';
}

/**
 * A sign followed by a number reads as one value, with or without
 * whitespace between them: Postgres folds `- 1` into the constant -1.
 */
function isSignedNumber(
  sql: string,
  tokens: readonly Token[],
  index: number,
  end: number,
): boolean {
  const first = tokens[index] as Token;
  const sign = sql.slice(first.start, first.end);
  if (first.kind !== 'operator' || (sign !== '-' && sign !== '+')) return false;
  const next = tokens[index + 1];
  const number = next?.kind === 'space' ? tokens[index + 2] : next;
  return number?.kind === 'number' && number.end === end;
}

/**
 * Decides whether the text at `[start, end)` of the query, which equals a
 * value from the request, changes the structure of the query. It does not
 * when it stays inside one token: inside a string, a quoted name or a
 * comment without touching the delimiters, or as one word or number.
 * Returns the reason when it does, else undefined.
 */
export function structureChange(
  sql: string,
  tokens: readonly Token[],
  start: number,
  end: number,
): string | undefined {
  const index = tokenAt(tokens, start);
  const first = tokens[index];
  if (!first || end <= start) return undefined;
  if (end <= first.end) {
    const isDelimited =
      first.kind === 'string' || first.kind === 'quoted' || first.kind === 'comment';
    return isDelimited ? insideDelimited(sql, first, start, end) : undefined;
  }
  if (first.start === start && isSignedNumber(sql, tokens, index, end)) return undefined;
  const last = tokenAt(tokens, end - 1);
  const closes = first.kind === 'string' || first.kind === 'quoted';
  if (closes && start >= first.innerStart) return 'value closes a quoted SQL string';
  return `value spans ${last - index + 1} SQL tokens`;
}
