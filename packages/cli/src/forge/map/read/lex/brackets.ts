import type { Tok } from './tokens.ts';

const CLOSES: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };
const OPENS = new Set(['(', '[', '{', '${']);

const isBracket = ({ k, v }: Tok) =>
  k === 'p' && (OPENS.has(v) || v === '`' || Object.hasOwn(CLOSES, v));

/**
 * Matches every bracket with its partner. A closing bracket that has none
 * closes nothing, and an open one left behind is dropped, so one line that
 * was misread costs that line and not the rest of the file.
 */
export function link(toks: readonly Tok[]): {
  match: Int32Array;
  parent: Int32Array;
  unbalanced: boolean;
} {
  const match = new Int32Array(toks.length).fill(-1);
  const parent = new Int32Array(toks.length).fill(-1);
  const open: number[] = [];
  const close = (i: number, at: number) => {
    const from = open[at] as number;
    open.length = at;
    match[from] = i;
    match[i] = from;
    parent[i] = open.at(-1) ?? -1;
  };
  toks.forEach(({ k, v }, i) => {
    parent[i] = open.at(-1) ?? -1;
    if (k !== 'p') return;
    if (OPENS.has(v)) open.push(i);
    else if (v === '`') {
      const top = open.length - 1;
      if (toks[open[top] ?? -1]?.v === '`') close(i, top);
      else open.push(i);
    } else if (CLOSES[v]) {
      const at = open.findLastIndex((from) => (toks[from] as Tok).v.endsWith(CLOSES[v] as string));
      if (at >= 0) close(i, at);
    }
  });
  return { match, parent, unbalanced: toks.some((tok, i) => match[i] === -1 && isBracket(tok)) };
}
