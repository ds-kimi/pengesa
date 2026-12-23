import { isReached, type Limit, MAX_FIELDS, type UserValue, type ValueSource } from '../types.ts';

/** Comments first: a quote in one opens nothing. */
const TOKEN = /#[^\n\r]*|"""(?:\\"""|[\s\S])*?(?:"""|$)|"(?:\\.|[^"\\\n\r])*"?/g;
const ESCAPE = /\\(?:u\{([\da-f]{1,8})\}|u([\da-f]{4})|(.))/gi;
const NAMED: Readonly<Record<string, string>> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

/** The value of a quoted string, with its escapes resolved. */
function unquote(literal: string): string {
  return literal
    .replace(/^"|"$/g, '')
    .replace(ESCAPE, (all, wide?: string, code?: string, one?: string) => {
      if (one !== undefined) return NAMED[one] ?? one;
      const point = Number.parseInt((wide ?? code) as string, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : all;
    });
}

/** The value of a block string: the indentation its lines share is not part of it. */
function unblock(literal: string): string {
  const text = literal.slice(3).replace(/"""$/, '').replace(/\\"""/g, '"""');
  const [first = '', ...rest] = text.split(/\r\n|\n|\r/);
  const indents = rest.filter((line) => /[^ \t]/.test(line)).map((line) => line.search(/[^ \t]/));
  const common = indents.reduce((least, indent) => Math.min(least, indent), Infinity);
  return [first, ...rest.map((line) => line.slice(common))].join('\n').trim();
}

/**
 * The string literals of a GraphQL document. An argument written in the
 * query text (`user(name: "ann")`) reaches the resolver as a value of its
 * own, which the document as a whole never is.
 */
export function graphqlValues(
  document: string,
  source: ValueSource,
  limit: Limit = MAX_FIELDS,
): UserValue[] {
  const out: UserValue[] = [];
  for (const [token] of document.matchAll(TOKEN)) {
    if (isReached(limit, out.length)) break;
    if (token[0] === '#') continue;
    const value = token.startsWith('"""') ? unblock(token) : unquote(token);
    if (value) out.push({ source, key: 'query', value });
  }
  return out;
}

/** True for the field that carries a GraphQL document: `query`, also in a batch. */
export function isGraphqlField(key: string, value: string): boolean {
  return (key === 'query' || key.endsWith('.query')) && value.includes('"');
}
