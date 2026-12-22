import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export interface Manifest {
  name?: string;
  type?: string;
  packageManager?: string;
  workspaces?: unknown;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

/** The `package.json` at `root`, or undefined when there is none or it does not parse. */
export function readManifest(root: string): Manifest | undefined {
  try {
    // Some Windows editors put a byte order mark first, which npm accepts.
    const text = readFileSync(join(root, 'package.json'), 'utf8').replace(/^\uFEFF/, '');
    const manifest = JSON.parse(text) as Manifest | null;
    return manifest && typeof manifest === 'object' ? manifest : undefined;
  } catch {
    return undefined;
  }
}

function versionIn(file: string): string | undefined {
  const { version } = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown };
  return typeof version === 'string' ? version : undefined;
}

/**
 * Version of `name` as installed for the app at `root`, read from disk. The
 * declared range in `package.json` says what may be installed, not what is,
 * and an advisory applies to what is. Some packages keep `package.json` out
 * of their `exports`, so resolution falls back to the folder Node looks in.
 */
export function installedVersion(root: string, name: string): string | undefined {
  try {
    return versionIn(createRequire(join(root, 'package.json')).resolve(`${name}/package.json`));
  } catch {
    const direct = join(root, 'node_modules', name, 'package.json');
    try {
      return existsSync(direct) ? versionIn(direct) : undefined;
    } catch {
      return undefined;
    }
  }
}

/** True when `name` is declared in `dependencies` or `devDependencies`. */
export function declares(manifest: Manifest, name: string): boolean {
  return Boolean(manifest.dependencies?.[name] ?? manifest.devDependencies?.[name]);
}
