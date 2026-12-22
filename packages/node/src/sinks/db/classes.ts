import { markHook, markSeen } from '../../runtime/hooks.ts';
import { type AnyMethod, isPatched } from '../patched.ts';
import { checkSql } from '../sql.ts';

/** The prototype of a driver class, or any object that carries its methods. */
export type Proto = Record<PropertyKey, unknown>;

// One class can be patched for two reasons: the automatic hook found the
// driver on disk, and the application passed an object of it to `guard()`.
// Each reason is a hook of its own in the report, so the class remembers
// both names and a call through it counts for both.
const HOOKS: unique symbol = Symbol.for('pengesa.hooks') as never;

/** The prototype in the chain of `proto` that defines `method` itself. */
export function ownerOf(proto: Proto | undefined, method: string): Proto | undefined {
  let current: Proto | null | undefined = proto;
  while (current && !Object.hasOwn(current, method)) {
    current = Object.getPrototypeOf(current) as Proto | null;
  }
  return current && typeof current[method] === 'function' ? current : undefined;
}

/** Replaces `method` where the class defines it, unless that was done already. */
export function patchMethod(
  proto: Proto | undefined,
  method: string,
  wrap: (original: AnyMethod) => AnyMethod,
): void {
  const owner = ownerOf(proto, method);
  const current = owner?.[method] as AnyMethod | undefined;
  if (!owner || !current || isPatched(current)) return;
  owner[method] = wrap(current);
}

/** Records that calls through objects of the class `proto` belong to `hook`. */
export function addHook(proto: Proto, hook: string): void {
  const own = Object.hasOwn(proto, HOOKS) ? (proto[HOOKS] as Set<string>) : new Set<string>();
  own.add(hook);
  Object.defineProperty(proto, HOOKS, { value: own, configurable: true });
  markHook(hook, 'installed');
}

/** The hooks a call on `target` went through, nearest class first. */
export function hooksOf(target: unknown): string[] {
  const names: string[] = [];
  let current = target as Proto | null | undefined;
  while (current) {
    if (Object.hasOwn(current, HOOKS)) names.push(...(current[HOOKS] as Set<string>));
    current = Object.getPrototypeOf(current) as Proto | null;
  }
  return names;
}

/**
 * Checks a query about to be sent through `target`, an object of a patched
 * class, with its bound values when known (see `checkSql`). Returns the error to raise
 * instead of sending it, else undefined.
 */
export function checkSqlOn(
  target: unknown,
  sql: string,
  options: Parameters<typeof checkSql>[2],
  values?: Parameters<typeof checkSql>[3],
  runsLater?: boolean,
): Error | undefined {
  const [hook = 'db', ...others] = hooksOf(target);
  for (const other of others) markSeen(other);
  return checkSql(sql, hook, options, values, runsLater);
}
