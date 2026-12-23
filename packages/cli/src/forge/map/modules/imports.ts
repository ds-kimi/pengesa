import type { Source } from '../read/lex/tokens.ts';

/** `name` of the module `spec`: an exported name, `default`, or `*` for all of it. */
export interface Import {
  spec: string;
  name: string;
}

/** What the file gives out: a name of its own, or one of another module. */
export type Export = { local: string } | Import;

export interface Links {
  imports: Map<string, Import>;
  exports: Map<string, Export>;
  /** `export * from`. */
  stars: string[];
}

/** The pairs of `{ a, b as c, type d }`: the outside name, then the local one. */
function pairsIn({ toks, match }: Source, open: number): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (let i = open + 1; i < (match[open] as number); i++) {
    const first = toks[i]?.v as string;
    if (first === ',' || (first === 'type' && toks[i + 1]?.k === 'w' && toks[i + 1]?.v !== 'as'))
      continue;
    const renamed = toks[i + 1]?.v === 'as';
    pairs.push([first, renamed ? (toks[i + 2]?.v as string) : first]);
    if (renamed) i += 2;
  }
  return pairs;
}

function readImport(source: Source, i: number, { imports }: Links): void {
  const { toks, match } = source;
  let at = toks[i + 1]?.v === 'type' && toks[i + 2]?.v !== 'from' ? i + 2 : i + 1;
  const found: Array<[string, string]> = [];
  while (at < toks.length && toks[at]?.k !== 's') {
    const v = toks[at]?.v as string;
    if (v === '{') {
      found.push(...pairsIn(source, at));
      at = match[at] as number;
    } else if (v === '*') {
      found.push(['*', toks[at + 2]?.v as string]);
      at += 2;
    } else if (toks[at]?.k === 'w' && v !== 'from') found.push(['default', v]);
    else if (v === '=' && toks[at + 1]?.v === 'require') at += 2;
    else if (v !== ',' && v !== 'from') return;
    at++;
  }
  const spec = toks[at]?.v;
  if (spec) for (const [name, local] of found) imports.set(local, { spec, name });
}

function readExport(source: Source, i: number, links: Links): void {
  const { toks, match } = source;
  let at = i + 1;
  const v = toks[at]?.v;
  if (v === '{') {
    const close = match[at] as number;
    const spec = toks[close + 1]?.v === 'from' ? toks[close + 2]?.v : undefined;
    for (const [inner, outer] of pairsIn(source, at))
      links.exports.set(outer, spec ? { spec, name: inner } : { local: inner });
  } else if (v === '*') {
    const named = toks[at + 1]?.v === 'as';
    const spec = toks[at + (named ? 4 : 2)]?.v as string;
    if (named) links.exports.set(toks[at + 2]?.v as string, { spec, name: '*' });
    else links.stars.push(spec);
  } else {
    const isDefault = v === 'default';
    while (/^(default|async|declare|abstract)$/.test(toks[at]?.v ?? '')) at++;
    const word = toks[at]?.v as string;
    const own = toks[at + 1]?.v === '*' ? at + 2 : at + 1;
    const isNamed = word === 'function' || word === 'class';
    if (isNamed) {
      const name = toks[own]?.k === 'w' ? (toks[own]?.v as string) : 'default';
      links.exports.set(isDefault ? 'default' : name, { local: name });
    } else if (isDefault) links.exports.set('default', { local: 'export default' });
  }
}

/**
 * The imports and exports of a file. `export const` is read with the
 * declarations, and `require()` and `module.exports` with the values.
 */
export function linksOf(source: Source): Links {
  const links: Links = { imports: new Map(), exports: new Map(), stars: [] };
  source.toks.forEach(({ k, v }, i) => {
    if (k !== 'w' || source.parent[i] !== -1 || source.toks[i - 1]?.v === '.') return;
    if (v === 'import' && source.toks[i + 1]?.v !== '(') readImport(source, i, links);
    else if (v === 'export') readExport(source, i, links);
  });
  return links;
}
