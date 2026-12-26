import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { modulesNamed, type Named, takenProblem } from './modules.ts';
import { wordsRefused } from './words.ts';

const ENDINGS = ['', '.ts', '.mts', '.js', '.mjs', '/index.ts', '/index.js'];

/** The other ways to write the file `spec` names: without its ending, or with the one it is built to. */
export function spellings(spec: string): string[] {
  const written = spec.replace(/\.(m?)js$/, '.$1ts');
  return [...ENDINGS.map((ending) => spec + ending), ...(written === spec ? [] : [written])];
}

/** Characters that make Node, for which an import is an address, open another file than the one of that name. */
const ADDRESS = /[%?#\\]/;
const CASES = /\.cases\.\w+$/;

/** The file `spec` names, with links followed as Node does: what it imports starts from there. */
export function fileNamed(from: string, spec: string): string | undefined {
  if (!/^\.\.?\//.test(spec) || ADDRESS.test(spec)) return undefined;
  const found = spellings(resolve(dirname(from), spec)).find(
    (path) => existsSync(path) && statSync(path).isFile(),
  );
  return found && realpathSync(found);
}

/** What is wrong with a file of `folder` that has the import `named`, which leads to `next`. */
function importProblem(
  folder: string,
  path: string,
  named: Named,
  next: string | undefined,
): string | undefined {
  if (named.spec === 'pengesa') return takenProblem(named);
  if (!next?.startsWith(join(folder, sep))) return 'only pengesa and files next to it are allowed';
  return CASES.test(next) && !CASES.test(path) ? 'a detector may not read cases' : undefined;
}

/** One file as it was read: what is wrong with it, and the files it imports. */
interface FileRead {
  problems: string[];
  next: string[];
}

/** The files read so far, by path: a helper is read once, however many detectors import it. */
export type Known = Map<string, FileRead>;

function readOne(root: string, folder: string, real: string, path: string): FileRead {
  if (path.endsWith('.json')) return { problems: [], next: [] };
  const name = relative(root, join(folder, relative(real, path)))
    .split(sep)
    .join('/');
  const { source, problems } = wordsRefused(name, readFileSync(path, 'utf8'));
  const next: string[] = [];
  for (const named of modulesNamed(source)) {
    const { spec, line } = named;
    const file = fileNamed(path, spec);
    const problem = importProblem(real, path, named, file);
    if (problem) problems.push(`${name}:${line}: imports "${spec}"; ${problem}`);
    else if (file) next.push(file);
  }
  return { problems, next };
}

export interface FilesRead {
  problems: string[];
  /** The files that were read, with links followed. */
  read: ReadonlySet<string>;
}

/**
 * Why `file`, or a file it imports, may not be a detector: see
 * `wordsRefused`. It may import `pengesa` and files of `folder`, and those
 * are read in turn. Nothing is run.
 */
export function readFiles(root: string, folder: string, file: string, known: Known): FilesRead {
  const real = realpathSync(folder);
  const first = realpathSync(file);
  if (!first.startsWith(join(real, sep)))
    return {
      problems: [`${relative(root, file).split(sep).join('/')} is a link out of its folder`],
      read: new Set(),
    };
  const queue = new Set([first]);
  const problems: string[] = [];
  for (const path of queue) {
    const read = known.get(path) ?? readOne(root, folder, real, path);
    known.set(path, read);
    problems.push(...read.problems);
    for (const next of read.next) queue.add(next);
  }
  return { problems, read: queue };
}
