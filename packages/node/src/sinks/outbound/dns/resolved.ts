import dns from 'node:dns';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { type AnyMethod, isPatched, standIn } from '../../patched.ts';
import { outboundOf, steeredBy } from '../steered.ts';
import { addressesOf } from './lookup.ts';

/** Addresses kept per request: more than any name answers with. */
const MAX_RESOLVED = 64;

/**
 * Remembers what a name the request chose resolved to. An application that
 * resolves a host itself and then dials the address makes a connection
 * whose host the request never spelled; the address counts as chosen by the
 * request all the same.
 */
function note(context: RequestContext, hostname: string, answer: unknown): void {
  const source = steeredBy(context, hostname);
  const outbound = outboundOf(context);
  const { resolved } = outbound;
  if (!source || resolved.length >= MAX_RESOLVED) return;
  for (const address of addressesOf(answer)) resolved.push({ ...source, text: address });
  delete outbound.passed;
}

/** Wraps a resolver function in its callback or its promise form. */
function watched(original: AnyMethod): AnyMethod {
  return function (this: unknown, ...args: unknown[]) {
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
  // Node keeps, under a symbol on `dns.lookup`, the names `util.promisify`
  // gives the callback's arguments. Without it `promisify(dns.lookup)`
  // would resolve with the address alone instead of `{ address, family }`.
  for (const symbol of Object.getOwnPropertySymbols(current)) {
    const descriptor = Object.getOwnPropertyDescriptor(current, symbol);
    if (descriptor && !Object.hasOwn(wrapped, symbol))
      Object.defineProperty(wrapped, symbol, descriptor);
  }
  methods[name] = wrapped;
}

/**
 * Follows names resolved with `dns.lookup` and `dns.resolve*`, in both APIs,
 * and with a `Resolver` of the application's own.
 */
export function watchResolver(): void {
  const targets = [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype];
  for (const name of ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny']) {
    for (const target of targets) patch(target, name);
  }
}
