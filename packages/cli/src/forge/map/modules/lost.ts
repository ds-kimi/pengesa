import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import { locate } from './find/locate.ts';
import type { App, Module } from './load.ts';

const NOT_CODE =
  /\.(?:css|s[ac]ss|less|svg|png|jpe?g|gif|webp|avif|ico|json|html?|txt|mdx?|node|wasm|g(?:raph)?ql|sql|ejs|pug|hbs|woff2?|vue|svelte|d)$|[?!]/;
// A generated client is a file git ignores; a query on it is known by its name.
const GENERATED = /prisma|generated|(?:^|\/)\.|\+types/i;

/** True when `spec` is written like a file of the app, and there is none. */
function isLost({ root, locator, aside }: App, spec: string, from: string): boolean {
  if (!/^(?:\.{1,2}(?:\/|$)|[@~]\/)/.test(spec) || NOT_CODE.test(spec)) return false;
  if (GENERATED.test(spec.replace(/^(?:\.{1,2}\/)+/, ''))) return false;
  if (locate(locator, spec, from) ?? locate({ ...locator, files: aside }, spec, from)) return false;
  // An alias that no config explains leads to a file that may well be there.
  if (!spec.startsWith('.')) return true;
  const path = join(root, posix.dirname(from), spec.replace(/\.[cm]?js$/, ''));
  return !['', '.d.ts', '.ts', '.tsx', '.js', '.mjs', '.cjs'].some((end) => existsSync(path + end));
}

/** The files with an import that leads to no file of the app. What it gives is taken for a package. */
export function lostImports(app: App): string[] {
  const specsOf = ({ imports, exports, stars }: Module) => {
    const links = [...imports.values(), ...exports.values()];
    return new Set([...stars, ...links.flatMap((link) => ('spec' in link ? link.spec : []))]);
  };
  // The file only: a report shows this line, and no text of the source.
  return [...app.modules.values()]
    .filter((module) =>
      [...specsOf(module)].some((spec) => spec && isLost(app, spec, module.source.path)),
    )
    .map((module) => module.source.path);
}
