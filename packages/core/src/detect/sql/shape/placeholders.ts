import type { Token } from '../token.ts';
import type { Part } from './parts.ts';

// Placeholders the tokenizers do not know: `?` of MySQL and SQLite drivers,
// `:name` of both, and in SQLite `?NNN`, `@name` and `$name`.
// https://www.sqlite.org/lang_expr.html#varparam
// Postgres is left out: its drivers send `$1`, and `?` there is a jsonb
// operator. In MySQL `@name` is a variable of the session, not a value.

/** Adds an operator run, with each `?` in it taken out as a placeholder. */
export function pushOperator(parts: Part[], text: string): void {
  for (const piece of text.match(/\?|[^?]+/g) ?? []) {
    parts.push({ kind: piece === '?' ? 'value' : 'op', text: piece });
  }
}

function textOf(sql: string, token: Token | undefined): string {
  return token ? sql.slice(token.start, token.end) : '';
}

/**
 * When token `i` ends with the sign of a named placeholder and the name
 * touches it: what stands before the sign in the same token, which is the
 * `=` of `id=@id` and otherwise empty. Undefined when there is no named
 * placeholder. A `:` next to another `:` is half of a cast, not a name.
 */
export function beforeNamed(
  sql: string,
  tokens: readonly Token[],
  i: number,
  sqlite: boolean,
): string | undefined {
  const token = tokens[i] as Token;
  const next = tokens[i + 1];
  if (next?.kind !== 'word' || next.start !== token.end) return undefined;
  const text = textOf(sql, token);
  if (text === ':') return textOf(sql, tokens[i - 1]) === ':' ? undefined : '';
  if (!sqlite) return undefined;
  if (text === '$') return '';
  return token.kind === 'operator' && /(?:^|[^@])@$/.test(text) ? text.slice(0, -1) : undefined;
}

/** True when token `i` is the number of an SQLite `?NNN`, already counted. */
export function placeholderIndexAt(sql: string, tokens: readonly Token[], i: number): boolean {
  const before = tokens[i - 1];
  return (
    before?.kind === 'operator' &&
    before.end === tokens[i]?.start &&
    textOf(sql, before).endsWith('?')
  );
}
