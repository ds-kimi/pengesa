import type { Source } from './tokens.ts';

/** Steps over `<T extends …>` when it leads to what `accepts` a token; else returns `i`. */
export function afterTypeArguments(source: Source, i: number, ends: readonly string[]): number {
  const { toks, match } = source;
  if (toks[i]?.v !== '<') return i;
  let depth = 0;
  for (let j = i; j < toks.length && j < i + 200; j++) {
    const v = toks[j]?.v;
    if (v === '<') depth++;
    else if (v === '>' && --depth === 0) return ends.includes(toks[j + 1]?.v ?? '') ? j + 1 : i;
    else if (v === ';' || v === ')') return i;
    else if ((match[j] as number) > j) j = match[j] as number;
  }
  return i;
}
