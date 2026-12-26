import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { readSource, type Source } from '../../../map/read/lex/tokens.ts';
import { MAKERS } from './elsewhere.ts';

const CODE = /\.(?:ts|mts|js|mjs)$/;
const OTHER = /\.(?:cases|d|test)\.\w+$/;

/** `export default ownedBy(…)`. A helper that is a function, or that only holds names, has none. */
const givesDetector = ({ toks }: Source): boolean =>
  toks.some(
    ({ v }, i) =>
      v === 'export' &&
      toks[i + 1]?.v === 'default' &&
      MAKERS.test(toks[i + 2]?.v ?? '') &&
      toks[i + 3]?.v === '(',
  );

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
