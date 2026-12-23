import type { Source } from '../../../map/read/lex/tokens.ts';

/**
 * The modules a file imports and then does nothing with. A detector that the
 * index imports and forgets to list is one the application never runs, and
 * nothing else says so. Any other mention of its name counts as a use.
 */
export function unusedImports({ toks }: Source): Set<string> {
  const unused = new Set<string>();
  toks.forEach(({ k, v }, from) => {
    if (k !== 'w' || v !== 'import') return;
    const to = toks.findIndex((tok, i) => i > from && tok.k === 's');
    if (to < 0) return;
    const names = new Set(toks.slice(from + 1, to).flatMap((tok) => (tok.k === 'w' ? tok.v : [])));
    const isUsed = toks.some(
      (tok, i) =>
        (i < from || i > to) && tok.k === 'w' && !/^(from|as)$/.test(tok.v) && names.has(tok.v),
    );
    if (!isUsed) unused.add((toks[to] as (typeof toks)[number]).v);
  });
  return unused;
}
