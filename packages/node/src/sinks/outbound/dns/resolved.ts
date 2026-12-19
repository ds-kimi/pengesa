import dns from 'node:dns';
import { promisify } from 'node:util';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { type AnyMethod, isPatched, standIn } from '../../patched.ts';
import { outboundOf, steeredBy } from '../steered.ts';

/** Addresses kept per request: more than any name answers with. */
const MAX_RESOLVED = 64;

/** The addresses in any answer of `lookup` or `resolve4`, in either API. */
function addressesIn(answer: unknown): string[] {
  const list = Array.isArray(answer) ? answer : [answer];
  return list
    .map((entry) => (typeof entry === 'string' ? entry : (entry as { address?: unknown })?.address))
    .filter((address): address is string => typeof address === 'string');
}

/**
 * Remembers what a name the request chose resolved to. An application that
 * resolves a host itself and then dials the address makes a connection
 * whose host the request never spelled; the address counts as chosen by the
 * request all the same.
 */
function note(context: RequestContext, hostname: string, answer: unknown): void {
  const source = steeredBy(context, hostname);
  const { resolved, checked } = outboundOf(context);
  if (!source || resolved.length >= MAX_RESOLVED) return;
  for (const address of addressesIn(answer)) resolved.push({ ...source, text: address });
  checked.clear();
}

/** Wraps a resolver function in its callback or its promise form. */
function watched(original: AnyMethod): AnyMethod {
  return function resolve(this: unknown, ...args: unknown[]) {
    const context = currentContext();
    const hostname = args[0];
    if (!context || typeof hostname !== 'string') return original.apply(this, args);
    const callback = args[args.length - 1];
    if (typeof callback === 'function') {
      args[args.length - 1] = (error: unknown, answer: unknown, ...rest: unknown[]) => {
        if (!error) note(context, hostname, answer);
        return (callback as AnyMethod)(error, answer, ...rest);
      };
      return original.apply(this, args);
    }
    const result = original.apply(this, args) as Promise<unknown> | undefined;
    void result?.then?.((answer) => note(context, hostname, answer)).catch(() => {});
    return result;
  };
}

function patch(target: object, name: string): void {
  const methods = target as Record<string, AnyMethod | undefined>;
  const current = methods[name];
  if (typeof current !== 'function' || isPatched(current)) return;
  const wrapped = standIn(watched(current), current);
  // `promisify(dns.lookup)` returns the version Node attached, not a wrapper
  // around the callback form: it resolves with an object.
  const custom = (current as { [promisify.custom]?: AnyMethod })[promisify.custom];
  if (custom) {
    Object.defineProperty(wrapped, promisify.custom, {
      value: watched(custom),
      configurable: true,
    });
  }
  methods[name] = wrapped;
}

/** Follows names resolved with `dns.lookup` and `dns.resolve*`, in both APIs. */
export function watchResolver(): void {
  for (const name of ['lookup', 'resolve', 'resolve4', 'resolve6']) {
    patch(dns, name);
    patch(dns.promises, name);
  }
}
