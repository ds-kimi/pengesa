import { existsSync } from 'node:fs';
import nodeModule from 'node:module';
import { join } from 'node:path';

/**
 * A `require` that starts from the application at `root`. A driver is
 * loaded from the application, never from this package, and never with a
 * bare `require` or `import` that a bundler would try to follow. Not
 * `import { createRequire }` either: webpack replaces a call to it, when it
 * cannot read the path, with `undefined`, and no driver would be hooked.
 */
function requireFrom(root: string): NodeJS.Require {
  return nodeModule.createRequire(join(root, 'package.json'));
}

/**
 * The driver `id` as the application at `root` would load it, or undefined
 * when it is not there: not installed, or bundled into the application.
 */
export function loadDriver<T>(root: string, id: string): T | undefined {
  try {
    return requireFrom(root)(id) as T;
  } catch {
    return undefined;
  }
}

/** The file `id` resolves to from the application, or undefined. */
export function resolveDriver(root: string, id: string): string | undefined {
  try {
    return requireFrom(root).resolve(id);
  } catch {
    return undefined;
  }
}

/**
 * Loads the module in `file`, or undefined when it is missing or cannot be
 * loaded this way (an ES module on a Node older than 22.12).
 */
export function loadFile<T>(root: string, file: string): T | undefined {
  if (!existsSync(file)) return undefined;
  return loadDriver<T>(root, file);
}
