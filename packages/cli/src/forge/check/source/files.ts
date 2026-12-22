import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { modulesNamed, wordsRefused } from './words.ts';

const ENDINGS = ['', '.ts', '.mts', '.js', '.mjs', '/index.ts', '/index.js'];

/** The other ways to write the file `spec` names: without its ending, or with the one it is built to. */
export function spellings(spec: string): string[] {
  const written = spec.replace(/\.(m?)js$/, '.$1ts');
  return [...ENDINGS.map((ending) => spec + ending), ...(written === spec ? [] : [written])];
}

function fileNamed(from: string, spec: string): string | undefined {
  return spellings(resolve(dirname(from), spec)).find(
    (path) => existsSync(path) && statSync(path).isFile(),
  );
}

/**
 * Why `file`, or a file it imports, may not be a detector: see
 * `wordsRefused`. It may import `pengesa` and files of `folder`, and those
 * are read in turn. Nothing is run.
 */
export function sourceProblems(root: string, folder: string, file: string): string[] {
  const queue = new Set([file]);
  const problems: string[] = [];
  for (const path of queue) {
    const name = relative(root, path).split(sep).join('/');
    if (path.endsWith('.json')) continue;
    const { source, problems: found } = wordsRefused(name, readFileSync(path, 'utf8'));
    problems.push(...found);
    for (const { spec, line } of modulesNamed(source)) {
      if (spec === 'pengesa') continue;
      const next = /^\.\.?\//.test(spec) ? fileNamed(path, spec) : undefined;
      if (next?.startsWith(join(folder, sep))) queue.add(next);
      else
        problems.push(
          `${name}:${line}: imports "${spec}"; only pengesa and files next to it are allowed`,
        );
    }
  }
  return problems;
}
