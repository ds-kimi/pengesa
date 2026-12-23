import { readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { readSource } from '../../../map/read/lex/tokens.ts';
import { spellings } from '../../source/files.ts';
import { modulesNamed, type Named } from '../../source/modules.ts';
import { makerIn } from './elsewhere.ts';
import { unusedImports } from './unused.ts';

const INDEX = /^index\.(ts|mts|js|mjs)$/;

export const isIndex = (name: string): boolean => INDEX.test(name);

/** What `index.ts` puts in use. */
export interface Listed {
  /** Its own name. */
  name: string;
  /** Every path its imports may stand for. */
  paths: ReadonlySet<string>;
  /** The names, from the folder of detectors, that a default from a folder below may stand for. */
  below: ReadonlySet<string>;
  /** The function with which it makes a detector itself, where no case can be next to it. */
  maker: string | undefined;
  /** The files it takes something from, as it names them. */
  used: ReadonlySet<string>;
}

/** The default of a file below is a detector; anything else it gives is seldom one: see `madeElsewhere`. */
function isDefault({ clause }: Named): boolean {
  const [first, second] = clause;
  if (first?.k === 'w' && first.v !== 'type' && (!second || second.v === ',')) return true;
  return clause.some(({ v }, i) => v === 'default' && clause[i + 1]?.v === 'as');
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
  const below = modulesNamed(source)
    .filter((named) => named.spec.startsWith('.') && isDefault(named))
    .flatMap(({ spec }) => all(spec))
    .filter(isBelow)
    .map((path) => relative(folder, path).split(sep).join('/'))
    .filter((path) => path.includes('/'));
  const unused = unusedImports(source);
  const used = modulesNamed(source).filter(({ spec }) => !unused.has(spec));
  return {
    name,
    paths: new Set(used.flatMap(({ spec }) => all(spec))),
    below: new Set(below),
    maker: makerIn(source),
    used: new Set(used.map(({ spec }) => spec)),
  };
}
