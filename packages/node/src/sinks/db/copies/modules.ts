import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

/** What is in `dir`, or nothing when it cannot be read. */
function list(dir: string): string[] {
  try {
    return readdirSync(dir).map((name) => join(dir, name));
  } catch {
    return [];
  }
}

/** The packages one level inside `modules`, scoped ones included. */
function packagesIn(modules: string): string[] {
  return list(modules).flatMap((dir) => (basename(dir).startsWith('@') ? list(dir) : [dir]));
}

// Every driver looks through the same folders at start-up, and an
// application can have a thousand packages.
let last: { root: string; folders: string[] } | undefined;

/** The `node_modules` nested in a package of the application at `root`, pnpm's store included. */
export function nestedModules(root: string): string[] {
  if (last?.root === root) return last.folders;
  const modules = join(root, 'node_modules');
  const store = list(join(modules, '.pnpm'));
  const folders = [...packagesIn(modules), ...store]
    .map((dir) => join(dir, 'node_modules'))
    .filter((dir) => existsSync(dir));
  last = { root, folders };
  return folders;
}
