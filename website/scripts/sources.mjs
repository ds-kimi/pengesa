// The packages of the library import each other by name. The site has its own install, where
// these names are unknown, so its tests point them at the sources, as next.config.ts does.
import { registerHooks } from 'node:module';

const packages = new URL('../../packages/', import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const name = specifier.match(/^@pengesa\/([a-z]+)$/)?.[1];
    return next(name ? new URL(`${name}/src/index.ts`, packages).href : specifier, context);
  },
});
