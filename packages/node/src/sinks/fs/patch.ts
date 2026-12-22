import fs from 'node:fs';
import { markHook } from '../../runtime/hooks.ts';
import { type AnyMethod, isPatched, standIn } from '../patched.ts';
import { checkPaths } from './check.ts';
import { globPaths } from './glob.ts';
import { ONE_PATH, PROMISE_ONLY, STREAMS, TWO_PATHS } from './methods.ts';

/** How a function reports a failure, which is how a block is reported too. */
type Style = 'throw' | 'callback' | 'reject';

function refuse(error: Error, style: Style, args: unknown[]): unknown {
  const callback = args[args.length - 1];
  if (style === 'callback' && typeof callback === 'function') {
    process.nextTick(callback as (error: Error) => void, error);
    return undefined;
  }
  if (style === 'reject') return Promise.reject(error);
  throw error;
}

/** How many leading arguments are paths, or how to pick them out. */
type Paths = number | ((args: unknown[]) => unknown[]);

function wrap(original: AnyMethod, name: string, paths: Paths, style: Style): AnyMethod {
  const base = name.replace(/Sync$/, '');
  const wrapped = function (this: unknown, ...args: unknown[]) {
    const picked = typeof paths === 'number' ? args : paths(args);
    const blocked = checkPaths(picked, typeof paths === 'number' ? paths : picked.length, base);
    return blocked ? refuse(blocked, style, args) : original.apply(this, args);
  };
  return standIn(wrapped, original);
}

function patch(target: object, name: string, paths: Paths, style: Style): void {
  const methods = target as Record<string, AnyMethod | undefined>;
  const current = methods[name];
  if (typeof current === 'function' && !isPatched(current)) {
    methods[name] = wrap(current, name, paths, style);
  }
}

/**
 * Hooks the path arguments of `fs` and `fs/promises`, in place. Preview:
 * the check itself is `path.sink`, and the hook can be left out with
 * `install(config, { hooks: { fs: false } })`. Safe to call twice.
 */
export function hookFs(): void {
  const groups = [
    [ONE_PATH, 1],
    [TWO_PATHS, 2],
  ] as const;
  for (const [names, paths] of groups) {
    for (const name of names) {
      patch(fs, name, paths, 'callback');
      patch(fs, `${name}Sync`, paths, 'throw');
      patch(fs.promises, name, paths, 'reject');
    }
  }
  for (const name of STREAMS) patch(fs, name, 1, 'throw');
  for (const name of PROMISE_ONLY) patch(fs, name, 1, 'reject');
  // `promises.glob` returns an async iterator, not a promise: a rejected
  // promise would surface as a TypeError in `for await`, so it throws.
  patch(fs, 'glob', globPaths, 'callback');
  patch(fs, 'globSync', globPaths, 'throw');
  patch(fs.promises, 'glob', globPaths, 'throw');
  markHook('fs', 'installed');
}
