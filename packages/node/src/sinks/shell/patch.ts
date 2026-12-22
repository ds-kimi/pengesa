import childProcess from 'node:child_process';
import { promisify } from 'node:util';
import { markHook } from '../../runtime/hooks.ts';
import { type AnyMethod, isPatched, standIn } from '../patched.ts';
import { checkStarted } from './check.ts';
import { readExec, readSpawn, type Started } from './command.ts';

type Read = (args: unknown[]) => Started | undefined;

const READERS: Record<string, Read> = {
  exec: readExec,
  execSync: readExec,
  execFile: readSpawn,
  execFileSync: readSpawn,
  spawn: readSpawn,
  spawnSync: readSpawn,
};

// `exec` calls the exported `execFile`, so one call from the application
// passes through two wrappers. Only the outermost one checks.
let inside = false;

function guarded(original: AnyMethod, read: Read, refuse: (error: Error) => unknown): AnyMethod {
  return function started(this: unknown, ...args: unknown[]) {
    if (inside) return original.apply(this, args);
    const blocked = checkStarted(read(args));
    if (blocked) return refuse(blocked);
    inside = true;
    try {
      return original.apply(this, args);
    } finally {
      inside = false;
    }
  };
}

/**
 * A block is thrown at the call, for the callback forms too: they return a
 * `ChildProcess` the caller goes on to use, and there is none to return.
 * Node itself throws from these functions for an argument it refuses.
 */
function wrap(original: AnyMethod, read: Read): AnyMethod {
  const wrapped = guarded(original, read, (error) => {
    throw error;
  });
  // `promisify(exec)` does not call `exec`: Node attaches a ready-made
  // promise version that holds the unpatched function.
  const custom = (original as { [promisify.custom]?: AnyMethod })[promisify.custom];
  if (custom) {
    const value = guarded(custom, read, (error) => Promise.reject(error));
    Object.defineProperty(wrapped, promisify.custom, { value, configurable: true });
  }
  return standIn(wrapped, original);
}

/**
 * Hooks every way `child_process` starts a program, in place, so the check
 * runs whichever way the application imported the module. Safe to call twice.
 */
export function hookChildProcess(): void {
  const target = childProcess as unknown as Record<string, AnyMethod>;
  for (const [name, read] of Object.entries(READERS)) {
    const current = target[name];
    if (typeof current === 'function' && !isPatched(current)) target[name] = wrap(current, read);
  }
  markHook('child_process', 'installed');
}
