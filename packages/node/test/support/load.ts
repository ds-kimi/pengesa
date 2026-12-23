import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The packages are only there once a test installed them.
// biome-ignore lint/suspicious/noExplicitAny: see above.
export type Loaded = any;

/** Loads packages installed in `root`, a folder outside the repository. */
export function loaderOf(root: string): (name: string) => Promise<Loaded> {
  const { resolve } = createRequire(join(root, 'package.json'));
  return (name) => import(pathToFileURL(resolve(name)).href);
}
