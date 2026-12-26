import { readFileSync, realpathSync } from 'node:fs';
import { readSource, type Source } from '../../../map/read/lex/tokens.ts';
import { fileNamed } from '../../source/files.ts';
import { modulesNamed } from '../../source/modules.ts';

export const MAKERS: RegExp =
  /^(defineDetector|neverFromClient|only(Files|Hosts|Queries)|ownedBy|sequence|trap)$/;

/** The function of pengesa with which a file makes a detector. */
export const makerIn = ({ toks }: Source): string | undefined =>
  toks.find(({ k, v }, i) => k === 'w' && MAKERS.test(v) && toks[i + 1]?.v === '(')?.v;

/**
 * The files that `index` takes something from, through any number of others,
 * and that make a detector, each with the function it makes it with. Those in
 * `tried` have cases of their own. The files are read, and none is run.
 */
export function madeElsewhere(
  index: string,
  used: ReadonlySet<string>,
  tried: readonly string[],
): Array<[path: string, maker: string]> {
  const known = new Set(tried.map((path) => realpathSync(path)));
  const queue = new Set([...used].flatMap((spec) => fileNamed(index, spec) ?? []));
  const found: Array<[string, string]> = [];
  for (const path of queue) {
    if (known.has(path) || !/\.[cm]?[jt]sx?$/.test(path)) continue;
    const source = readSource(path, readFileSync(path, 'utf8'));
    const modules = modulesNamed(source);
    const maker = makerIn(source);
    // `sequence` and `trap` are names an application can have for something else.
    if (maker && modules.some(({ spec }) => /^pengesa(\/|$)/.test(spec))) found.push([path, maker]);
    for (const { spec } of modules) {
      const next = fileNamed(path, spec);
      if (next) queue.add(next);
    }
  }
  return found;
}
