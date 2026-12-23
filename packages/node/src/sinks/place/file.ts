import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, parse, relative, sep } from 'node:path';
import type { Source } from './source.ts';

const NOT_OURS =
  /[\\/]node_modules[\\/]|^turbopack:|[\\/]\.next-internal[\\/]|[\\/]webpack[\\/](?:bootstrap|runtime)/;

/** Code of a dependency, or what a bundler adds. */
export function isLibrary(file: string): boolean {
  return NOT_OURS.test(file);
}

/**
 * True for a file of pengesa, whose own frames come first. `own` is one of
 * them: the others are beside it when it is built, and in the `src` of a
 * package beside its own when it runs from its repository.
 */
export function isOwn(file: string, own: string): boolean {
  const path = file.replaceAll('\\', '/');
  const base = own.replaceAll('\\', '/').replace(/\/[^/]+\/src\/.*$|\/[^/]*$/, '');
  return path.startsWith(`${base}/`) && /^\/(?:[^/]+\/src\/|[^/]+$)/.test(path.slice(base.length));
}

/** What was built, when the map has it: the file on the disk may have changed since. */
function textOf(source: Source): string | undefined {
  if (source.content !== undefined) return source.content;
  try {
    return readFileSync(source.file, 'utf8');
  } catch {
    return undefined;
  }
}

/** Nobody writes a line this long: a bundler or a minifier does, the one of Prisma's client too. */
const MAX_LINE = 1_000;

/**
 * False when no word starts at this place of the source, so it cannot be a
 * call: the file changed since it was loaded, or a loader compiled it and
 * told nobody. A line that is wrong is worse than none.
 */
export function isPlausible(source: Source): boolean {
  const text = textOf(source);
  if (text === undefined) return false;
  const line = text.split('\n')[source.line - 1] ?? '';
  if (line.length > MAX_LINE) return false;
  const at = source.column - 1;
  return (
    /[\w$#([`]/.test(line[at] ?? '') && !/[\w$]{2}/.test(line.slice(Math.max(0, at - 1), at + 1))
  );
}

/**
 * The name of a file from the root of the app, or undefined outside it: a
 * path of the machine must not leave it. The root is where the process was
 * started, or, when that is no package (`/`, a home), the package of the file.
 */
export function nameInApp(file: string): string | undefined {
  const cwd = process.cwd();
  if (!file.startsWith(cwd.endsWith(sep) ? cwd : cwd + sep)) return undefined;
  let root = cwd;
  if (!existsSync(join(cwd, 'package.json'))) {
    root = dirname(file);
    while (root !== cwd && !existsSync(join(root, 'package.json'))) root = dirname(root);
    if (root === parse(root).root) return undefined;
  }
  return relative(root, file).replaceAll('\\', '/');
}
