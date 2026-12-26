import { afterTypeArguments } from './lex/generics.ts';
import type { Source } from './lex/tokens.ts';

/** From the first token to the last, both included. */
export interface Span {
  from: number;
  to: number;
}

// A line that starts with a word begins a statement, unless the line before
// it or the word itself says the expression goes on.
const GOES_ON = new Set(['instanceof', 'in', 'of', 'as', 'satisfies', 'extends', 'implements']);
const WAITS = new Set(['return', 'await', 'typeof', 'new', 'extends', 'async', 'default', 'as']);
// No expression holds one of these at the start of a line, whatever is before
// it: `as Client<Pool>` and nothing else on the line, then `export default`.
const BEGINS =
  /^(export|import|const|let|var|return|if|for|while|switch|try|throw|break|continue)$/;

export function startsStatement({ toks }: Source, i: number): boolean {
  const tok = toks[i];
  const before = toks[i - 1];
  if (!tok?.first || !before) return false;
  if (tok.v === '@') return true;
  if (tok.k !== 'w' || GOES_ON.has(tok.v)) return false;
  const isLabel = toks[i + 1]?.v === ':' || before.v === '.' || before.v === '?.';
  if (BEGINS.test(tok.v) && !isLabel) return tok.v !== 'import' || toks[i + 1]?.v !== '(';
  // `count++` and `this.db!` end an expression, `a +` and `!` do not.
  if (/^(?:\+\+|--|!)$/.test(before.v)) return /^[\w$)\]]/.test(toks[i - 2]?.v ?? '');
  if (before.k === 'p') return [')', ']', '}', '`'].includes(before.v);
  return !WAITS.has(before.v);
}

const AFTER_TYPES = ['(', '`', '=>', '{', ';'];

/** Where a longer expression ends is kept for each step of it: thousands in a row may run to one end. */
const LONG = 64;
const ends = new WeakMap<Source, Map<number, number>>();

/** The last token of the expression that starts at `from`: before its `,`, its `;` or its line end. */
export function expressionEnd(source: Source, from: number): number {
  const { toks, match } = source;
  const known = ends.get(source) ?? new Map<number, number>();
  const passed: number[] = [];
  let i = from;
  while (i < toks.length) {
    const { k, v } = toks[i] as Source['toks'][number];
    // Only what comes after the first token is the same for every start.
    const end = i > from ? known.get(i) : undefined;
    if (end !== undefined) i = end;
    if (end !== undefined || (i > from && startsStatement(source, i))) break;
    if (i > from) passed.push(i);
    if (k === 'p' && (v === ',' || v === ';')) break;
    const partner = match[i] as number;
    if (partner >= 0 && partner < i) break;
    // The `,` of `new Map<string, Pool>()` and of `<A, B>(a: A) => …` ends nothing.
    i = partner > i ? partner + 1 : Math.max(i + 1, afterTypeArguments(source, i, AFTER_TYPES));
  }
  if (passed.length > LONG) {
    ends.set(source, known);
    for (const at of passed) known.set(at, i);
  }
  return Math.max(from, i - 1);
}

// What comes before a `{` that is part of a type, in `f(): Promise<{ a: string }> {`.
const TYPE_BEFORE = new Set([':', '|', '&', '<', ',', '=>', '[', '(', 'is']);

/** The body `{ … }` of the function whose parameters open at `paren`, or undefined for a mere signature. */
export function bodyAfter(source: Source, paren: number): Span | undefined {
  const { toks, match } = source;
  const close = match[paren] as number;
  if (close < 0) return undefined;
  let i = close + 1;
  while (i < toks.length) {
    const v = toks[i]?.v as string;
    if (toks[i]?.k === 'p') {
      if (v === '{' && !TYPE_BEFORE.has(toks[i - 1]?.v ?? '')) {
        const to = match[i] as number;
        return to < 0 ? undefined : { from: i, to };
      }
      if (v === ';' || v === '}' || v === ')') return undefined;
    }
    if (startsStatement(source, i)) return undefined;
    const partner = match[i] as number;
    i = partner > i ? partner + 1 : i + 1;
  }
  return undefined;
}

/** The arguments of the call whose parenthesis opens at `paren`. */
export function argumentsOf(source: Source, paren: number): Span[] {
  const { toks, match } = source;
  const close = match[paren] as number;
  const found: Span[] = [];
  let from = paren + 1;
  for (let i = from; i <= close; i++) {
    if (i === close || toks[i]?.v === ',') {
      if (i > from) found.push({ from, to: i - 1 });
      from = i + 1;
    } else if ((match[i] as number) > i) i = match[i] as number;
  }
  return found;
}

/** The parameter list of the function `span` starts with, or holds first. */
export function parametersIn({ toks, match }: Source, { from, to }: Span): Span | undefined {
  for (let i = from; i <= to; i++) {
    if (toks[i]?.v === '(' && toks[i]?.k === 'p') return { from: i, to: match[i] as number };
    // `app => { … }`: one parameter, no parenthesis.
    if (toks[i + 1]?.v === '=>') return { from: i, to: i };
    if (toks[i]?.v === '{') return undefined;
  }
  return undefined;
}
