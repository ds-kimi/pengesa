import { existsSync, realpathSync } from 'node:fs';
// The default export: a Node before 22.15 has no `registerHooks`, and naming
// it in an import would stop every command there, not only this one.
import nodeModule, { type ResolveFnOutput, type ResolveHookContext } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spellings } from '../source/files.ts';

type Next = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput;

/**
 * Finds `specifier` as Node does, then as a bundler would. `pengesa` is the
 * one of this command first: a repository can hold a package of that name
 * whose code nobody has read.
 */
function find(specifier: string, context: ResolveHookContext, next: Next): ResolveFnOutput {
  // Node writes what `next` is given into `context`: the importer has to be kept.
  const importer = { ...context };
  if (specifier === 'pengesa')
    try {
      return next(specifier, { ...importer, parentURL: import.meta.url });
    } catch {}
  try {
    return next(specifier, { ...importer });
  } catch (error) {
    for (const spelling of specifier.startsWith('.') ? spellings(specifier) : []) {
      try {
        return next(spelling, { ...importer });
      } catch {}
    }
    throw error;
  }
}

/**
 * Runs `load` with the files below `path` found and read the way a
 * bundler does, since they are written for one: `./owner` stands for
 * `./owner.ts`, and `import` works whatever `type` the application has.
 *
 * Only a file in `accepted` is run. An import is an address for Node, which
 * drops a space at its end for one: it can open another file than the one
 * that was read.
 */
export async function withResolver<T>(
  path: string,
  accepted: ReadonlySet<string>,
  load: () => Promise<T>,
): Promise<T> {
  // Node names the files it loads with links followed.
  const folder = pathToFileURL(join(existsSync(path) ? realpathSync(path) : path, '/')).href;
  const hooks = nodeModule.registerHooks?.({
    resolve(specifier, context, next) {
      const isFromOurs = specifier !== 'pengesa' && context.parentURL?.startsWith(folder);
      const found = find(specifier, context, next as Next);
      const isOurs = found.url.startsWith(folder);
      if ((isOurs || isFromOurs) && !(isOurs && accepted.has(fileURLToPath(found.url))))
        throw new Error(`import "${specifier}" opens a file that was not read`);
      if (!isOurs || found.url.endsWith('.json')) return found;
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
