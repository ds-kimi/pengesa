import { bodyAfter, expressionEnd, type Span, startsStatement } from './expression.ts';
import { afterTypeArguments } from './lex/generics.ts';
import type { Source } from './lex/tokens.ts';
import { membersOf } from './members.ts';
import { pastAssigned } from './refers.ts';

/** A name the file gives to a function, a class or a value. */
export interface Decl extends Span {
  name: string;
  kind: 'function' | 'class' | 'value';
  /** First token of the value; absent for functions and classes. */
  init?: number;
  /** Its `const`, `let` or `var`; absent for functions and classes. */
  said?: number;
  /** For `const { a: b } = init`: `a`. */
  member?: string;
  members: ReadonlyMap<string, Span>;
  /** The name after `extends`. */
  base?: number;
  /** The block it is visible in; absent at the top of the file. */
  scope?: Span;
}

/** No type or head of a class is longer; without a bound, a file of broken code is read once for each word. */
const MAX_HEAD = 2000;

// After the name and the type of a declaration.
const ENDS_NAME = new Set(['=', ';', ')', 'of', 'in']);

const NO_MEMBERS: ReadonlyMap<string, Span> = new Map();

function scopeAt({ match, block }: Source, i: number): { scope?: Span } {
  const open = block[i] as number;
  return open >= 0 ? { scope: { from: open, to: match[open] as number } } : {};
}

/** `function name() {}` or `class Name {}` at `i`, the keyword. */
function named(source: Source, i: number): Decl | undefined {
  const { toks, match } = source;
  const isClass = toks[i]?.v === 'class';
  const at = toks[i + 1]?.v === '*' ? i + 2 : i + 1;
  const own = toks[at]?.k === 'w' && toks[at]?.v !== 'extends';
  // A function with no name is part of the value that holds it.
  if (!own && toks[i - 1]?.v !== 'default' && toks[i - 2]?.v !== 'default') return undefined;
  const name = own ? (toks[at]?.v as string) : 'default';
  let open = own ? at + 1 : at;
  if (!isClass) {
    open = afterTypeArguments(source, open, ['(']);
    const body = toks[open]?.v === '(' ? bodyAfter(source, open) : undefined;
    return body && { name, kind: 'function', from: i, to: body.to, members: NO_MEMBERS };
  }
  let base = 0;
  // `class A<T extends { id: string }>` opens a brace that is not its body.
  open = afterTypeArguments(source, open, ['{', 'extends', 'implements']);
  for (const last = open + MAX_HEAD; open < toks.length; open++) {
    if (open > last) return undefined;
    if (toks[open]?.v === 'extends') base ||= open + 1;
    if (toks[open]?.v !== '{') continue;
    // `extends Base<{ id: string }>`: a type, not the body.
    if (!/^[<,:|&]$/.test(toks[open - 1]?.v ?? '')) break;
    open = Math.max(open, match[open] as number);
  }
  const to = match[open] ?? -1;
  if (to < 0) return undefined;
  const members = membersOf(source, open);
  return { name, kind: 'class', from: i, to, members, ...(base && { base }) };
}

/** The names in `{ a, b: c, ...rest }`, each with the member it stands for. */
function destructured({ toks, match }: Source, open: number): Array<[string, string]> {
  const names: Array<[string, string]> = [];
  for (let i = open + 1; i < (match[open] as number); i++) {
    const before = toks[i - 1]?.v;
    if (toks[i]?.k === 'w' && (before === '{' || before === ',')) {
      const renamed = toks[i + 1]?.v === ':' && toks[i + 2]?.k === 'w';
      names.push([toks[renamed ? i + 2 : i]?.v as string, toks[i]?.v as string]);
    } else if ((match[i] as number) > i) i = match[i] as number;
  }
  return names;
}

/** What `const`, `let` or `var` at `i` declares. */
function values(source: Source, i: number): Decl[] {
  const { toks, match } = source;
  const found: Decl[] = [];
  let at = i + 1;
  while (at < toks.length) {
    // `let limit, orderBy = []`: the first has no value.
    while (toks[at + 1]?.v === ',') at += 2;
    // `const a = f(b, g(c` in broken code: what comes after that comma is no name.
    if (toks[at]?.k === 'w' && !/^[=:!]$/.test(toks[at + 1]?.v ?? '')) break;
    const pattern = toks[at]?.v === '{' ? destructured(source, at) : undefined;
    let eq = pattern ? (match[at] as number) + 1 : at + 1;
    // `let user: User` has no value: the next line, or the `;`, ends it.
    const last = eq + MAX_HEAD;
    while (eq < last && !ENDS_NAME.has(toks[eq]?.v ?? ';') && !startsStatement(source, eq))
      eq = Math.max(eq, match[eq] as number) + 1;
    if (toks[eq]?.v !== '=') break;
    const init = pastAssigned(source, eq + 1);
    const to = expressionEnd(source, init);
    const members = toks[init]?.v === '{' ? membersOf(source, init) : NO_MEMBERS;
    const base = { kind: 'value' as const, from: init, to, init, said: i, members };
    for (const [name, member] of pattern ?? []) found.push({ ...base, name, member });
    if (!pattern) found.push({ ...base, name: toks[at]?.v as string });
    if (toks[to + 1]?.v !== ',') break;
    at = to + 2;
  }
  return found;
}

/** Every function, class and value the file names, at any depth. */
export function declarationsOf(source: Source): Map<string, Decl[]> {
  const found = new Map<string, Decl[]>();
  source.toks.forEach(({ k, v }, i) => {
    if (k !== 'w' || source.toks[i - 1]?.v === '.') return;
    let made: Decl[] = [];
    if (v === 'function' || v === 'class') made = [named(source, i)].filter((d) => d !== undefined);
    else if (/^(?:const|let|var)$/.test(v) || (v === 'using' && source.toks[i + 2]?.v === '='))
      made = values(source, i);
    for (const decl of made) {
      const list = found.get(decl.name) ?? [];
      found.set(decl.name, list);
      list.push({ ...decl, ...scopeAt(source, i) });
    }
  });
  return found;
}
