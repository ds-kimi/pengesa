import { existsSync, realpathSync } from 'node:fs';
// The default export: a Node before 22.15 has no `registerHooks`, and naming
// it in an import would stop every command there, not only this one.
import nodeModule, { type ResolveFnOutput, type ResolveHookContext } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spellings } from '../source/files.ts';

type Next = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput;

/**
 * Finds `specifier` as Node does, then as a bundler would. `pengesa` is the
 * one of this command first: a repository can hold a package of that name
 * whose code nobody has read.
 */
function find(specifier: string, context: ResolveHookContext, next: Next): ResolveFnOutput {
  if (specifier === 'pengesa')
    try {
      return next(specifier, { ...context, parentURL: import.meta.url });
    } catch {}
  try {
    return next(specifier, context);
  } catch (error) {
    for (const spelling of specifier.startsWith('.') ? spellings(specifier) : []) {
      try {
        return next(spelling, context);
      } catch {}
    }
    throw error;
  }
}

/**
 * Runs `load` with the files below `path` found and read the way a
 * bundler does, since they are written for one: `./owner` stands for
 * `./owner.ts`, and `import` works whatever `type` the application has.
 */
export async function withResolver<T>(path: string, load: () => Promise<T>): Promise<T> {
  // Node names the files it loads with links followed.
  const folder = pathToFileURL(join(existsSync(path) ? realpathSync(path) : path, '/')).href;
  const hooks = nodeModule.registerHooks?.({
    resolve(specifier, context, next) {
      const found = find(specifier, context, next as Next);
      if (!found.url.startsWith(folder) || found.url.endsWith('.json')) return found;
      const format = found.url.endsWith('ts') ? 'module-typescript' : 'module';
      return { ...found, format };
    },
  });
  try {
    return await load();
  } finally {
    hooks?.deregister();
  }
}
