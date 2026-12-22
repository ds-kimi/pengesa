import { readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { readSource, type Source } from '../../map/read/lex/tokens.ts';
import { spellings } from '../source/files.ts';
import { modulesNamed } from '../source/words.ts';
import { unusedImports } from './unused.ts';

const INDEX = /^index\.(ts|mts|js|mjs)$/;
const MAKERS = /^(defineDetector|neverFromClient|only(Files|Hosts|Queries)|ownedBy|sequence|trap)$/;

export const isIndex = (name: string): boolean => INDEX.test(name);

/** What `index.ts` puts in use. */
export interface Listed {
  /** Its own name. */
  name: string;
  /** Every path its imports may stand for. */
  paths: ReadonlySet<string>;
  /** The names, from the folder of detectors, that a default import from a folder below may stand for. */
  below: ReadonlySet<string>;
  /** The function with which it makes a detector itself, where no case can be next to it. */
  maker: string | undefined;
}

/** The modules a file imports the default export of: a detector is one, a helper seldom. */
function defaultsNamed(source: Source): string[] {
  const { toks } = source;
  return toks.flatMap(({ v, k }, i) => {
    const isDefault = toks[i + 1]?.k === 'w' && /^(from|,)$/.test(toks[i + 2]?.v ?? '');
    if (k !== 'w' || v !== 'import' || !isDefault || toks[i + 1]?.v === 'type') return [];
    const spec = toks.slice(i).find((tok) => tok.k === 's');
    return spec ? [spec.v] : [];
  });
}

/** What the index among `names` lists, or undefined without one: then every detector is in use. */
export function listed(folder: string, names: readonly string[]): Listed | undefined {
  const name = names.find(isIndex);
  if (!name) return undefined;
  const source = readSource(name, readFileSync(join(folder, name), 'utf8'));
  // The endings Node does not run are bundled all the same.
  const all = (spec: string) => [
    ...spellings(resolve(folder, spec)),
    ...['.tsx', '.jsx', '.cts', '.cjs'].map((ending) => resolve(folder, spec) + ending),
  ];
  const isBelow = (path: string) => path.startsWith(join(folder, sep));
  const below = defaultsNamed(source)
    .filter((spec) => spec.startsWith('.'))
    .flatMap(all)
    .filter(isBelow)
    .map((path) => relative(folder, path).split(sep).join('/'))
    .filter((path) => path.includes('/'));
  const { toks } = source;
  const unused = unusedImports(source);
  const used = modulesNamed(source).filter(({ spec }) => !unused.has(spec));
  return {
    name,
    paths: new Set(used.flatMap(({ spec }) => all(spec))),
    below: new Set(below),
    maker: toks.find(({ k, v }, i) => k === 'w' && MAKERS.test(v) && toks[i + 1]?.v === '(')?.v,
  };
}
