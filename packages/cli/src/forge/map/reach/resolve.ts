import { locate } from '../modules/find/locate.ts';
import type { Import } from '../modules/imports.ts';
import type { App, Module } from '../modules/load.ts';
import type { Chain } from '../read/chains.ts';
import type { Decl } from '../read/declare.ts';

/** What a name stands for: something the app wrote, a whole module, or a package. */
export type Target =
  | { module: Module; decl: Decl }
  | { module: Module; decl?: undefined }
  | { package: string; name: string };

const MAX_HOPS = 12;

function decl(module: Module, name: string): Target | undefined {
  const found = module.decls.get(name)?.find(({ scope }) => !scope);
  return found && { module, decl: found };
}

/** What `module` exports as `name`, through any number of files that only pass it on. */
export function exported(app: App, module: Module, name: string, hops = 0): Target | undefined {
  if (hops > MAX_HOPS) return undefined;
  const found = module.exports.get(name);
  if (found && 'spec' in found) return imported(app, module, found, hops + 1);
  if (found) return decl(module, found.local) ?? named(app, module, found.local, 0, hops + 1);
  for (const spec of module.stars) {
    const target = imported(app, module, { spec, name }, hops + 1);
    if (target && !('package' in target)) return target;
  }
  return undefined;
}

/** What an import leads to. A file that cannot be found counts as a package. */
export function imported(
  app: App,
  from: Module,
  { spec, name }: Import,
  hops = 0,
): Target | undefined {
  const path = locate(app.locator, spec, from.source.path);
  const module = path === undefined ? undefined : app.modules.get(path);
  if (!module) return { package: spec, name };
  if (name === '*') return { module };
  const target = exported(app, module, name, hops);
  // `require()` and a default import of a CommonJS file give the whole module.
  return target ?? (name === 'default' ? { module } : undefined);
}

/** What `name` means at the token `at`: the nearest declaration, then the imports. */
export function named(
  app: App,
  module: Module,
  name: string,
  at: number,
  hops = 0,
): Target | undefined {
  let nearest: Decl | undefined;
  for (const candidate of module.decls.get(name) ?? []) {
    const { scope } = candidate;
    if (scope && (at < scope.from || at > scope.to)) continue;
    const size = scope ? scope.to - scope.from : Number.POSITIVE_INFINITY;
    const best = nearest?.scope ? nearest.scope.to - nearest.scope.from : Number.POSITIVE_INFINITY;
    if (!nearest || size < best) nearest = candidate;
  }
  if (nearest) return { module, decl: nearest };
  const link = module.imports.get(name);
  return link && imported(app, module, link, hops);
}

/** The module named by `require('x')` or `import('x')`. */
export function required(app: App, module: Module, { root }: Chain): Target | undefined {
  if ((root.name !== 'require' && root.name !== 'import') || root.call === undefined)
    return undefined;
  const spec = module.source.toks[root.call + 1];
  return spec?.k === 's' ? imported(app, module, { spec: spec.v, name: 'default' }) : undefined;
}
