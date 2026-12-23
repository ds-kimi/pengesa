import { sniffText } from '@pengesa/core';
import { formObject } from './args.ts';

// Far below the depth where `JSON.stringify` runs out of stack.
const MAX_DEPTH = 200;

interface Step {
  into: object;
  key: string;
  value: unknown;
  depth: number;
}

/** What holds the values of `value`, for the kinds JSON would write as `{}`. */
function opened(value: object): object {
  if (value instanceof Map) return [...value];
  if (value instanceof Set) return [...value];
  if (value instanceof FormData) return formObject(value);
  return value;
}

/** A value with nothing inside, as the text a handler can make of it. */
function leaf(value: unknown): unknown {
  if (typeof value === 'bigint') return String(value);
  // React lets the client name a server action as a value. Under `toJSON`,
  // `JSON.stringify` would call it and write its answer for all that is next to it.
  if (typeof value === 'function') return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Blob) return (value as { name?: string }).name;
  if (value instanceof ArrayBuffer) return sniffText(new Uint8Array(value));
  if (ArrayBuffer.isView(value))
    return sniffText(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  return value;
}

/** Writes `value` under `key`. Not an assignment: the client may name a field `__proto__`. */
function put(into: object, key: string, value: unknown): void {
  Object.defineProperty(into, key, { value, enumerable: true, configurable: true, writable: true });
}

/**
 * The arguments of a server action as JSON text, for the sink checks: on a
 * runtime where the request could not be seen at dispatch, these are the
 * values the client controls. The client also chooses their kinds: React
 * sends a `BigInt`, a `Map`, binary data or an object that holds itself, and
 * one that JSON cannot write must not hide the others. Walked without
 * recursion, each object once, since a short message can name one a billion
 * times; what lies too deep is written next to the arguments.
 */
export function argsAsJson(args: readonly unknown[]): string {
  const root: unknown[] = [];
  const seen = new Set<object>();
  const steps: Step[] = args.map((value, i) => ({ into: root, key: String(i), value, depth: 0 }));
  // The list grows while it is walked.
  for (const step of steps) {
    const value = leaf(step.value);
    if (typeof value !== 'object' || value === null) {
      put(step.into, step.key, value);
      continue;
    }
    if (seen.has(value)) continue;
    seen.add(value);
    const inner = opened(value);
    const copy = Array.isArray(inner) ? [] : {};
    const deep = step.depth >= MAX_DEPTH;
    if (deep) root.push(copy);
    else put(step.into, step.key, copy);
    const depth = deep ? 0 : step.depth + 1;
    for (const [key, held] of Object.entries(inner))
      steps.push({ into: copy, key, value: held, depth });
  }
  return JSON.stringify(root);
}
