import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { readSource, type Source } from '../../../map/read/lex/tokens.ts';
import { MAKERS } from './elsewhere.ts';

/** Those Node does not run are told of: a bundler takes them. */
const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const OTHER = /\.(?:cases|d|test)\.\w+$/;

/**
 * `export default ownedBy(…)`, or the name of what one of them made. A helper
 * that is a function, or that only holds names, has neither.
 */
function givesDetector({ toks }: Source): boolean {
  const isMade = (i: number) =>
    MAKERS.test(toks[i]?.v ?? '') && /^[(<]$/.test(toks[i + 1]?.v ?? '');
  const at = toks.findIndex(({ v }, i) => v === 'export' && toks[i + 1]?.v === 'default') + 2;
  if (at < 2) return false;
  const name = toks[at]?.v;
  return (
    isMade(at) || toks.some(({ v }, i) => v === name && toks[i + 1]?.v === '=' && isMade(i + 2))
  );
}

/**
 * The detectors in the folders below `folder`, for an app with no index to
 * name them: a file with cases next to it, or whose default is made where
 * it is exported. The rest of what stands there is taken for helpers.
 */
export function detectorsBelow(folder: string): string[] {
  const names = readdirSync(folder, { recursive: true, encoding: 'utf8' });
  return names
    .filter((name) => name.includes(sep) && CODE.test(name) && !OTHER.test(name))
    .filter((name) => !name.split(sep).includes('node_modules'))
    .filter((name) => {
      const stem = join(folder, name.replace(CODE, '.cases'));
      if (['.ts', '.mts', '.js', '.mjs'].some((end) => existsSync(stem + end))) return true;
      return givesDetector(readSource(basename(name), readFileSync(join(folder, name), 'utf8')));
    })
    .map((name) => name.split(sep).join('/'))
    .sort();
}
