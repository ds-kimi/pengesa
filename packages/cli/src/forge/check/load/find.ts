import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isIndex, listed } from './listed.ts';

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

/**
 * Every detector in `pengesa/detectors/`: each file but the index, the cases
 * and the types. One that the index takes from a folder below, or makes
 * itself, is in use too: left out, the command would say that all is proved.
 */
export function findDetectors(root: string): Files[] {
  const folder = join(root, DETECTORS);
  if (!existsSync(folder)) return [];
  const names = readdirSync(folder).sort();
  const index = listed(folder, names);
  const isFile = (name: string) =>
    statSync(join(folder, name), { throwIfNoEntry: false })?.isFile();
  const below = [...(index?.below ?? [])].filter((name) => CODE.test(name) && isFile(name));
  const found = [...names, ...below]
    .filter((name) => (CODE.test(name) || BUNDLED.test(name)) && !isIndex(name))
    .filter((name) => !/\.(cases|d|test)\.\w+$/.test(name))
    .map((name) => filesOf(folder, name, index?.paths.has(join(folder, name)) ?? true));
  if (!index?.maker) return found;
  const refused = `\`${index.maker}\` makes a detector here, where it has no cases: give it a file of its own`;
  const file = `${DETECTORS}/${index.name}`;
  return [...found, { file, casesFile: undefined, wired: true, refused }];
}
