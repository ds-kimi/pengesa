import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type PackageManager, packageManagerOf } from './manager.ts';
import { declares, installedVersion, type Manifest, readManifest } from './manifest.ts';

export type Framework = 'next' | 'fastify' | 'express' | 'hono' | 'koa' | 'node';

export interface Project {
  root: string;
  manifest: Manifest;
  framework: Framework;
  /** Installed version, else the declared range, else undefined. */
  frameworkVersion: string | undefined;
  packageManager: PackageManager;
  typescript: boolean;
  /** Folder that holds the entry files, relative to the root: `''` or `'src'`. */
  dir: string;
  /** True when `pengesa` is already a dependency. */
  hasPengesa: boolean;
}

// Next first: a Next app may also list express for a custom server, and the
// Next entry covers that server too.
const FRAMEWORKS: readonly Framework[] = ['next', 'fastify', 'express', 'hono', 'koa'];

/**
 * Where Next looks for `instrumentation.ts`: next to `app/` or `pages/`,
 * which is `src/` when the project uses that layout.
 */
function entryDir(root: string, framework: Framework): string {
  if (framework !== 'next') return '';
  const atRoot = ['app', 'pages'].some((d) => existsSync(join(root, d)));
  const inSrc = ['app', 'pages'].some((d) => existsSync(join(root, 'src', d)));
  return inSrc && !atRoot ? 'src' : '';
}

/** Reads what `init`, `doctor` and `replay` need to know about the app at `root`. */
export function detectProject(root: string): Project | undefined {
  const manifest = readManifest(root);
  if (!manifest) return undefined;
  const framework = FRAMEWORKS.find((name) => declares(manifest, name)) ?? 'node';
  const declared = manifest.dependencies?.[framework] ?? manifest.devDependencies?.[framework];
  return {
    root,
    manifest,
    framework,
    frameworkVersion: installedVersion(root, framework) ?? declared,
    packageManager: packageManagerOf(root, manifest),
    typescript: existsSync(join(root, 'tsconfig.json')) || declares(manifest, 'typescript'),
    dir: entryDir(root, framework),
    hasPengesa: declares(manifest, 'pengesa'),
  };
}
