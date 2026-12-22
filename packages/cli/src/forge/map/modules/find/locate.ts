import { posix } from 'node:path';
import type { Alias } from './aliases.ts';
import { filesFor } from './conditions.ts';
import { type Package, packageOf } from './packages.ts';

const ENDINGS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts'];
const INDEX = ENDINGS.slice(1).map((ending) => `/index${ending}`);

/** Finds the file a specifier names, among the files of the app. */
export interface Locator {
  files: ReadonlySet<string>;
  packages: readonly Package[];
  aliases: readonly Alias[];
}

/** The file at `path`, with the endings and the `index` Node and bundlers add. */
function fileAt(files: ReadonlySet<string>, path: string): string | undefined {
  // TypeScript is imported under the name it will have once compiled.
  const bare = path.replace(/\.([cm]?)jsx?$/, '');
  const candidates = [path, bare].flatMap((base) =>
    [...ENDINGS, ...INDEX].map((ending) => base + ending),
  );
  return candidates.find((candidate) => files.has(candidate));
}

function throughAlias({ files, aliases }: Locator, spec: string, from: string): string | undefined {
  for (const { dir, prefix, exact, targets } of aliases) {
    if (dir && !from.startsWith(`${dir}/`)) continue;
    if (exact ? spec !== prefix : !spec.startsWith(prefix)) continue;
    for (const target of targets) {
      const path = posix.normalize(
        posix.join(dir, target + (exact ? '' : spec.slice(prefix.length))),
      );
      const file = fileAt(files, path);
      if (file) return file;
    }
  }
  return undefined;
}

/** The first of `paths`, from the folder `dir`, that is a file of the app. */
function firstOf(files: ReadonlySet<string>, dir: string, paths: string[]): string | undefined {
  for (const path of paths) {
    const file = fileAt(files, posix.normalize(posix.join(dir, path)));
    if (file) return file;
  }
  return undefined;
}

/** A package of the same repository: its folder stands for what it exports. */
function throughWorkspace({ files, packages }: Locator, spec: string): string | undefined {
  const own = packages.find(({ name }) => name && (spec === name || spec.startsWith(`${name}/`)));
  if (!own?.name) return undefined;
  const inside = spec.slice(own.name.length);
  const named = firstOf(files, own.dir, filesFor(own.exports, `.${inside}`));
  if (named) return named;
  const bases = inside ? [`/src${inside}`, inside] : [own.main && `/${own.main}`, '/src', ''];
  for (const base of bases) {
    const path = base === undefined ? undefined : posix.normalize(posix.join(own.dir, base));
    const file = path === undefined ? undefined : fileAt(files, path === '.' ? 'index' : path);
    if (file) return file;
  }
  return undefined;
}

/** The file of the app that `spec` leads to from the file `from`; undefined for a package. */
export function locate(locator: Locator, spec: string, from: string): string | undefined {
  if (spec.startsWith('.'))
    return fileAt(locator.files, posix.normalize(posix.join(posix.dirname(from), spec)));
  if (spec.startsWith('#')) {
    const own = packageOf(locator.packages, from);
    const file = own && firstOf(locator.files, own.dir, filesFor(own.imports, spec));
    if (file) return file;
  }
  return throughAlias(locator, spec, from) ?? throughWorkspace(locator, spec);
}
