import { PATCHED } from '../patched.ts';
import { checkCode } from './check.ts';

/** The source a call would compile, or undefined when it compiles nothing checkable. */
export type Source = (args: unknown[]) => string | undefined;

type Callable = (...args: unknown[]) => unknown;

function refuseIfInjected(hook: string, source: Source, args: unknown[]): void {
  const code = source(args);
  const blocked = code === undefined ? undefined : checkCode(hook, code);
  if (blocked) throw blocked;
}

/**
 * A stand-in for `original` that checks what it compiles, called or
 * constructed. A proxy rather than a wrapper: `instanceof`, `prototype`,
 * static members and subclassing all reach the original unchanged, and the
 * original itself is never modified.
 */
export function guard<T extends object>(original: T, hook: string, source: Source): T {
  return new Proxy(original, {
    apply(target, self, args) {
      refuseIfInjected(hook, source, args);
      return Reflect.apply(target as Callable, self, args);
    },
    construct(target, args, newTarget) {
      refuseIfInjected(hook, source, args);
      return Reflect.construct(target as Callable, args, newTarget);
    },
    get(target, key, receiver) {
      return key === PATCHED ? true : Reflect.get(target, key, receiver);
    },
  });
}
