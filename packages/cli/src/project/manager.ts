import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Manifest } from './manifest.ts';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

const LOCKFILES: ReadonlyArray<[string, PackageManager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];

/**
 * The package manager the project uses: the `packageManager` field first,
 * since Corepack enforces it, then the lockfile. npm when neither says.
 */
export function packageManagerOf(root: string, manifest: Manifest): PackageManager {
  const declared = manifest.packageManager?.split('@')[0];
  if (declared === 'pnpm' || declared === 'yarn' || declared === 'bun' || declared === 'npm')
    return declared;
  for (const [file, manager] of LOCKFILES) if (existsSync(join(root, file))) return manager;
  return 'npm';
}

/** The commands to print, in the words of the project's package manager. */
export function commandsOf(manager: PackageManager): {
  add: string;
  exec: string;
  run: (script: string) => string;
} {
  if (manager === 'npm')
    return { add: 'npm install pengesa', exec: 'npx pengesa', run: (s) => `npm run ${s}` };
  if (manager === 'bun')
    return { add: 'bun add pengesa', exec: 'bunx pengesa', run: (s) => `bun run ${s}` };
  return {
    add: `${manager} add pengesa`,
    exec: `${manager} exec pengesa`,
    run: (s) => `${manager} ${s}`,
  };
}
