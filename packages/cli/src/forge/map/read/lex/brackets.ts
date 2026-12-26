import type { Tok } from './tokens.ts';

const CLOSES: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };
const OPENS = new Set(['(', '[', '{', '${']);

const isBracket = ({ k, v }: Tok) =>
  k === 'p' && (OPENS.has(v) || v === '`' || Object.hasOwn(CLOSES, v));

/** What the file gives for every token: its partner, the bracket it is in, the block it is in. */
export interface Brackets {
  match: Int32Array;
  parent: Int32Array;
  block: Int32Array;
  unbalanced: boolean;
}

/** The `{` around every token, without a walk up through every `(` between them. */
function blocksOf(toks: readonly Tok[], parent: Int32Array): Int32Array {
  const block = new Int32Array(toks.length).fill(-1);
  for (let i = 0; i < toks.length; i++) {
    const open = parent[i] as number;
    if (open >= 0) block[i] = toks[open]?.v === '{' ? open : (block[open] as number);
  }
  return block;
}

/**
 * Matches every bracket with its partner. A closing bracket that has none
 * closes nothing, and an open one left behind is dropped, so one line that
 * was misread costs that line and not the rest of the file.
 */
export function link(toks: readonly Tok[]): Brackets {
  const match = new Int32Array(toks.length).fill(-1);
  const parent = new Int32Array(toks.length).fill(-1);
  const open: number[] = [];
  // How many of each kind wait: a `]` with no `[` must not look through thousands of `(`.
  const waiting: Record<string, number> = { '(': 0, '[': 0, '{': 0, '`': 0 };
  const kindOf = (i: number | undefined) => (toks[i ?? -1]?.v ?? '').slice(-1);
  const close = (i: number, kind: string) => {
    let from = open.pop() as number;
    for (; kindOf(from) !== kind; from = open.pop() as number) (waiting[kindOf(from)] as number)--;
    (waiting[kind] as number)--;
    match[from] = i;
    match[i] = from;
    parent[i] = open.at(-1) ?? -1;
  };
  toks.forEach(({ k, v }, i) => {
    parent[i] = open.at(-1) ?? -1;
    if (k !== 'p') return;
    const kind = CLOSES[v] ?? v;
    if (OPENS.has(v) || (v === '`' && kindOf(open.at(-1)) !== '`')) {
      open.push(i);
      (waiting[v.slice(-1)] as number)++;
    } else if (waiting[kind]) close(i, kind);
  });
  const unbalanced = toks.some((tok, i) => match[i] === -1 && isBracket(tok));
  return { match, parent, block: blocksOf(toks, parent), unbalanced };
}
