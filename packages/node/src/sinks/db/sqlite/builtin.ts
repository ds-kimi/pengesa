import { type AnyMethod, standIn } from '../../patched.ts';
import type { Proto } from '../classes.ts';
import { loadDriver } from '../resolve.ts';
import { patchClass } from './classes.ts';

const HOOK = 'node:sqlite';

type Held = Parameters<typeof process.emitWarning>[];

/**
 * Runs `load` and holds back the warning of an experimental module: Node 22
 * writes one when it loads `node:sqlite`, and most applications never open a
 * database with it. Any other warning goes out as it comes.
 */
export function heldBack<T>(load: () => T): { result: T; held: Held } {
  const held: Held = [];
  const emit = process.emitWarning;
  process.emitWarning = ((...args: Held[number]) => {
    if ((args as unknown[])[1] === 'ExperimentalWarning') held.push(args);
    else Reflect.apply(emit, process, args);
  }) as typeof process.emitWarning;
  try {
    return { result: load(), held };
  } finally {
    process.emitWarning = emit;
  }
}

/** Gives the warning held back to the application that does use the module. */
function warnOnUse(proto: Proto, held: Held): void {
  for (const method of ['prepare', 'exec']) {
    const original = proto[method] as AnyMethod;
    const warning = standIn(function warned(this: unknown, ...args: unknown[]) {
      for (const each of held.splice(0)) Reflect.apply(process.emitWarning, process, each);
      return original.apply(this, args);
    }, original);
    proto[method] = warning;
  }
}

/**
 * Hooks the SQLite built into Node. No record is made where Node has none, or
 * hides it behind a flag: a hook that was never tried is not "not on disk".
 */
export function hookNodeSqlite(root: string): void {
  type Builtin = { DatabaseSync?: { prototype?: Proto } };
  const { result, held } = heldBack(() => loadDriver<Builtin>(root, 'node:sqlite'));
  const proto = result?.DatabaseSync?.prototype;
  if (!proto) return;
  patchClass(proto, HOOK);
  if (held.length) warnOnUse(proto, held);
}
