// The default export: a Node before 22.15 has no `registerHooks`, and naming
// it in an import would stop every command there, not only this one.
import nodeModule, { type ResolveFnOutput, type ResolveHookContext } from 'node:module';
import { spellings } from '../source/files.ts';

type Next = (specifier: string, context?: Partial<ResolveHookContext>) => ResolveFnOutput;

/** Finds `specifier` as Node does, then as a bundler would. */
function find(specifier: string, context: ResolveHookContext, next: Next): ResolveFnOutput {
  try {
    return next(specifier, context);
  } catch (error) {
    const own = { ...context, parentURL: import.meta.url };
    if (specifier === 'pengesa') return next(specifier, own);
    for (const spelling of specifier.startsWith('.') ? spellings(specifier) : []) {
      try {
        return next(spelling, context);
      } catch {}
    }
    throw error;
  }
}

/**
 * Runs `load` with the files below `folder` found and read the way a
 * bundler does, since they are written for one: `./owner` stands for
 * `./owner.ts`, and `import` works whatever `type` the application has. An
 * application without `pengesa` installed gets the one of this command.
 */
export async function withResolver<T>(folder: string, load: () => Promise<T>): Promise<T> {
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
