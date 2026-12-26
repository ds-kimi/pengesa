import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { detectorsBelow } from './index/below.ts';
import { madeElsewhere } from './index/elsewhere.ts';
import { isIndex, type Listed, listed } from './index/listed.ts';

export const DETECTORS = 'pengesa/detectors';

/** The files of one detector. */
export interface Files {
  /** From the root of the app, with `/`. */
  file: string;
  /** `<name>.cases.ts` next to it, when there is one. */
  casesFile: string | undefined;
  /** False when `index.ts` lists the detectors of the app and not this one. */
  wired: boolean;
  /** Why it cannot be tried, seen from its name or from the index. */
  refused?: string;
}

const CODE = /\.(ts|mts|js|mjs)$/;
const BUNDLED = /\.([jt]sx|c[jt]s)$/;

/** The files of the detector `name`, given from the folder of detectors. */
function filesOf(folder: string, name: string, wired: boolean): Files {
  const stem = name.replace(CODE, '.cases');
  const cases = ['.ts', '.mts', '.js', '.mjs'].find((end) => existsSync(join(folder, stem + end)));
  return {
    file: `${DETECTORS}/${name}`,
    casesFile: cases && CODE.test(name) ? `${DETECTORS}/${stem}${cases}` : undefined,
    wired,
    ...(BUNDLED.test(name) && { refused: 'Node does not run it: name it .ts, .mts, .js or .mjs' }),
  };
}

/** What the index puts in use from where no case can be next to it. */
function untried(root: string, index: Listed, found: readonly Files[]): Files[] {
  const folder = join(root, DETECTORS);
  const own = join(folder, index.name);
  const tried = found.map(({ file }) => join(root, file));
  const all = [
    ...(index.maker ? [[own, index.maker]] : []),
    ...madeElsewhere(own, index.used, tried),
  ];
  return all.map(([path = own, maker]) => ({
    file: relative(realpathSync(root), realpathSync(path)).split(sep).join('/'),
    casesFile: undefined,
    wired: true,
    refused: `\`${maker}\` makes a detector here, where it has no cases: give it a file of its own in ${DETECTORS}/, as the default export`,
  }));
}

/**
 * Every detector in `pengesa/detectors/`: each file but the index, the cases
 * and the types. One that the index makes itself, or takes from
 * somewhere else, is in use too, and so is one in a folder below when there
 * is no index: left out, the command would say that all is proved.
 */
export function findDetectors(root: string): Files[] {
  const folder = join(root, DETECTORS);
  if (!existsSync(folder)) return [];
  const names = readdirSync(folder).sort();
  const index = listed(folder, names);
  const isFile = (name: string) =>
    statSync(join(folder, name), { throwIfNoEntry: false })?.isFile();
  const below = index
    ? [...index.below].filter((name) => CODE.test(name) && isFile(name))
    : detectorsBelow(folder);
  const found = [...names, ...below]
    .filter((name) => (CODE.test(name) || BUNDLED.test(name)) && !isIndex(name))
    .filter((name) => !/\.(cases|d|test)\.\w+$/.test(name))
    .map((name) => filesOf(folder, name, index?.paths.has(join(folder, name)) ?? true));
  return index ? [...found, ...untried(root, index, found)] : found;
}
