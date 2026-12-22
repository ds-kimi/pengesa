import { posix } from 'node:path';
import { readText } from './walk.ts';

/** One `package.json` of the repository. */
export interface Package {
  /** Its folder from the root; empty for the root itself. */
  dir: string;
  name?: string;
  main?: string;
  /** Everything it declares, whatever the list. */
  uses: Readonly<Record<string, string>>;
}

function readPackage(root: string, path: string): Package {
  const dir = posix.dirname(path) === '.' ? '' : posix.dirname(path);
  try {
    const json = JSON.parse(readText(root, path)) as Record<string, unknown>;
    const uses = { ...(json.devDependencies as object), ...(json.dependencies as object) };
    const { name, main } = json;
    return {
      dir,
      uses,
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof main === 'string' ? { main } : {}),
    };
  } catch {
    return { dir, uses: {} };
  }
}

/** The packages of the repository, the deepest folder first. */
export function packagesOf(root: string, manifests: readonly string[]): Package[] {
  return manifests
    .map((path) => readPackage(root, path))
    .sort((a, b) => b.dir.length - a.dir.length || a.dir.localeCompare(b.dir));
}

/** The package the file at `path` belongs to: the nearest one above it. */
export function packageOf(packages: readonly Package[], path: string): Package | undefined {
  return packages.find(({ dir }) => !dir || path.startsWith(`${dir}/`));
}
