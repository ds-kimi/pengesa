import childProcess from 'node:child_process';
import { promisify } from 'node:util';
import { markHook } from '../../runtime/hooks.ts';
import { type AnyMethod, isPatched, standIn } from '../patched.ts';
import { checkPrograms } from './allowed.ts';
import { checkStarted } from './check.ts';
import { readExec, readSpawn, type Started } from './command.ts';
import { execPrograms, forkPrograms, type Programs, spawnPrograms } from './programs.ts';

type Check = (args: unknown[]) => Error | undefined;

/** `commands.allow` first: what it refuses never starts, whatever its arguments. */
function both(
  programs: (args: unknown[]) => Programs,
  read: (args: unknown[]) => Started | undefined,
): Check {
  return (args) => checkPrograms(() => programs(args)) ?? checkStarted(read(args));
}

const viaShell = both(execPrograms, readExec);
const byFile = both(spawnPrograms, readSpawn);

const CHECKS: Record<string, Check> = {
  exec: viaShell,
  execSync: viaShell,
  execFile: byFile,
  execFileSync: byFile,
  spawn: byFile,
  spawnSync: byFile,
  // Its arguments go to a module of the application: only the program counts.
  fork: (args) => checkPrograms(() => forkPrograms(args)),
};

// `exec` calls the exported `execFile`, so one call from the application
// passes through two wrappers. Only the outermost one checks.
let inside = false;

function guarded(original: AnyMethod, check: Check, refuse: (error: Error) => unknown): AnyMethod {
  return function started(this: unknown, ...args: unknown[]) {
    if (inside) return original.apply(this, args);
    const blocked = check(args);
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
function wrap(original: AnyMethod, check: Check): AnyMethod {
  const wrapped = guarded(original, check, (error) => {
    throw error;
  });
  // `promisify(exec)` does not call `exec`: Node attaches a ready-made
  // promise version that holds the unpatched function.
  const custom = (original as { [promisify.custom]?: AnyMethod })[promisify.custom];
  if (custom) {
    const value = guarded(custom, check, (error) => Promise.reject(error));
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
  for (const [name, check] of Object.entries(CHECKS)) {
    const current = target[name];
    if (typeof current === 'function' && !isPatched(current)) target[name] = wrap(current, check);
  }
  markHook('child_process', 'installed');
}
