import type { SqlDialect } from '../inject.ts';
import type { Token } from '../token.ts';
import { beforeNamed, placeholderIndexAt, pushOperator } from './placeholders.ts';

/** One piece of a query that its shape keeps. */
export interface Part {
  kind: 'value' | 'word' | 'name' | 'op' | 'punct';
  text: string;
}

export const VALUE: Part = { kind: 'value', text: '?' };

// Words that are followed by an expression. After one, a sign belongs to
// the number that follows: in `LIMIT -1` it does, in `price -1` it is a
// subtraction. A parenthesis after one is a group, not a call.
export const KEYWORDS: ReadonlySet<string> = new Set([
  ...['select', 'distinct', 'where', 'having', 'on', 'set', 'return', 'returning', 'by', 'limit'],
  ...['offset', 'and', 'or', 'not', 'in', 'is', 'like', 'ilike', 'between', 'case', 'when', 'then'],
  ...['else', 'values', 'value', 'from', 'join', 'using', 'as', 'exists', 'union', 'all', 'except'],
  ...['intersect', 'over', 'filter', 'conflict', 'key', 'with'],
]);

const LITERAL_WORDS = new Set(['true', 'false', 'null']);

/**
 * True when a value may come next. `strict` leaves out keywords, for a word
 * like NULL that is a value in `= NULL` and syntax in `IS NOT NULL`.
 */
function opensValue(part: Part | undefined, strict: boolean): boolean {
  if (part?.kind === 'op') return true;
  if (part?.kind === 'punct') return part.text === '(' || part.text === ',' || part.text === '[';
  return !strict && (!part || (part.kind === 'word' && KEYWORDS.has(part.text)));
}

/**
 * Adds a number as a value. A sign written before it belongs to the value,
 * so `= -5` and `= 5` read the same; in `=-5` the sign is the last
 * character of an operator run.
 */
function pushNumber(parts: Part[]): void {
  const last = parts.at(-1);
  if (last?.kind === 'op' && /[+-]$/.test(last.text)) {
    if (last.text.length > 1) {
      parts[parts.length - 1] = { kind: 'op', text: last.text.slice(0, -1) };
    } else if (opensValue(parts.at(-2), false)) parts.pop();
  }
  parts.push(VALUE);
}

/** Adds one token that stands for itself; false when the query has no shape. */
function pushToken(parts: Part[], kind: Token['kind'], text: string): boolean {
  if (kind === 'string' || kind === 'param') parts.push(VALUE);
  else if (kind === 'quoted') parts.push({ kind: 'name', text });
  else if (kind === 'operator') parts.push({ kind: 'op', text });
  else if (kind === 'punct') parts.push({ kind, text });
  else if (kind === 'word') {
    const word = text.toLowerCase();
    // Drivers that write values into the text write these three bare.
    const literal = LITERAL_WORDS.has(word) && opensValue(parts.at(-1), true);
    parts.push(literal ? VALUE : { kind, text: word });
  } else return kind === 'space' || kind === 'comment';
  return true;
}

/**
 * The significant parts of a tokenized query, with every literal and
 * placeholder turned into one `?`. Undefined when a string or comment is
 * not closed or a character has no place in SQL: such a query has no shape.
 */
export function partsOf(
  sql: string,
  tokens: readonly Token[],
  dialect: SqlDialect,
): Part[] | undefined {
  const parts: Part[] = [];
  const marks = dialect !== 'postgres';
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] as Token;
    if (!token.closed) return undefined;
    const text = sql.slice(token.start, token.end);
    // SQLite stops there, so what stands after the comment is not in the query.
    if (token.kind === 'comment' && text.includes('\0')) return undefined;
    const named = marks ? beforeNamed(sql, tokens, i, dialect === 'sqlite') : undefined;
    if (named !== undefined) {
      pushOperator(parts, named);
      parts.push(VALUE);
      i++;
    } else if (token.kind === 'number') {
      if (!(marks && placeholderIndexAt(sql, tokens, i))) pushNumber(parts);
    } else if (marks && token.kind === 'operator') pushOperator(parts, text);
    else if (!pushToken(parts, token.kind, text)) return undefined;
  }
  return parts;
}
