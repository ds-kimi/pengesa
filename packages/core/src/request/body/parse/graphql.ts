import { MAX_FIELDS, type UserValue, type ValueSource } from '../types.ts';

/** Offset after the string that opens at `at`, where the document has a `"`. */
function endOfString(document: string, at: number): number {
  for (let i = at + 1; i < document.length; i++) {
    const c = document[i];
    if (c === '\\') i++;
    else if (c === '"' || c === '\n') return i + 1;
  }
  return document.length;
}

/** The value of a quoted string: GraphQL escapes are the ones JSON has. */
function unquote(literal: string): string {
  try {
    return JSON.parse(literal) as string;
  } catch {
    return literal.slice(1, -1);
  }
}

/** Reads the string at `at`; returns its value and the offset after it. */
function readString(document: string, at: number): [string, number] {
  if (document.startsWith('"""', at)) {
    const close = document.indexOf('"""', at + 3);
    const end = close === -1 ? document.length : close;
    return [document.slice(at + 3, end).trim(), end + 3];
  }
  const end = endOfString(document, at);
  return [unquote(document.slice(at, end)), end];
}

/**
 * The string literals of a GraphQL document. An argument written in the
 * query text (`user(name: "ann")`) reaches the resolver as a value of its
 * own, which the document as a whole never is.
 */
export function graphqlValues(
  document: string,
  source: ValueSource,
  limit: number = MAX_FIELDS,
): UserValue[] {
  const out: UserValue[] = [];
  let at = document.indexOf('"');
  while (at !== -1 && out.length < limit) {
    const [value, end] = readString(document, at);
    if (value) out.push({ source, key: 'query', value });
    at = document.indexOf('"', end);
  }
  return out;
}

/** True for the field that carries a GraphQL document: `query`, also in a batch. */
export function isGraphqlField(key: string, value: string): boolean {
  return (key === 'query' || key.endsWith('.query')) && value.includes('"');
}
