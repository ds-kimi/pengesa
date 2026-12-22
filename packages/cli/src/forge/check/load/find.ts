import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readSource } from '../../map/read/lex/tokens.ts';
import { spellings } from '../source/files.ts';
import { modulesNamed } from '../source/words.ts';

export const DETECTORS = 'pengesa/detectors';

/** The files of one detector. */
export interface Files {
  /** From the root of the app, with `/`. */
  file: string;
  /** `<name>.cases.ts` next to it, when there is one. */
  casesFile: string | undefined;
  /** False when `index.ts` lists the detectors of the app and not this one. */
  wired: boolean;
}

const CODE = /\.(ts|mts|js|mjs)$/;
const INDEX = /^index\.(ts|mts|js|mjs)$/;

/** The files `index.ts` imports, or undefined without an index: then all are in use. */
function listed(folder: string, names: readonly string[]): Set<string> | undefined {
  const index = names.find((name) => INDEX.test(name));
  if (!index) return undefined;
  const source = readSource(index, readFileSync(join(folder, index), 'utf8'));
  return new Set(modulesNamed(source).flatMap(({ spec }) => spellings(resolve(folder, spec))));
}

/** Every detector in `pengesa/detectors/`: each file but the index, the cases and the types. */
export function findDetectors(root: string): Files[] {
  const folder = join(root, DETECTORS);
  if (!existsSync(folder)) return [];
  const names = readdirSync(folder).sort();
  const used = listed(folder, names);
  return names
    .filter((name) => CODE.test(name) && !INDEX.test(name) && !/\.(cases|d|test)\.\w+$/.test(name))
    .map((name) => {
      const stem = name.replace(CODE, '.cases.');
      const cases = names.find((other) => other.startsWith(stem) && CODE.test(other));
      return {
        file: `${DETECTORS}/${name}`,
        casesFile: cases && `${DETECTORS}/${cases}`,
        wired: used?.has(join(folder, name)) ?? true,
      };
    });
}
