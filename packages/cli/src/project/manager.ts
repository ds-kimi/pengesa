import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Manifest, readManifest } from './manifest.ts';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

const LOCKFILES: ReadonlyArray<[string, PackageManager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];

function saidIn(root: string, manifest: Manifest | undefined): PackageManager | undefined {
  const declared = manifest?.packageManager?.split('@')[0];
  if (declared === 'pnpm' || declared === 'yarn' || declared === 'bun' || declared === 'npm')
    return declared;
  for (const [file, manager] of LOCKFILES) if (existsSync(join(root, file))) return manager;
  return undefined;
}

/**
 * The package manager the project uses: the `packageManager` field first,
 * since Corepack enforces it, then the lockfile. A package of a workspace has
 * neither, and its root has both. npm when nothing says.
 */
export function packageManagerOf(root: string, manifest: Manifest): PackageManager {
  const own = saidIn(root, manifest);
  if (own) return own;
  for (let dir = dirname(root); dir !== dirname(dir); dir = dirname(dir)) {
    const above = readManifest(dir);
    // A lockfile alone may be a stray one in the home folder.
    if (above?.workspaces || existsSync(join(dir, 'pnpm-workspace.yaml')))
      return saidIn(dir, above) ?? 'npm';
  }
  return 'npm';
}
