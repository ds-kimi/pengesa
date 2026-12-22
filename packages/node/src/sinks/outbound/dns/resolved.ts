import dns from 'node:dns';
import net from 'node:net';
import { classifyHost } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { type AnyMethod, isPatched, standIn } from '../../patched.ts';
import { noteSteered, steeredBy } from '../steered.ts';
import { addressesOf } from './lookup.ts';
import { namesIn } from './names.ts';

/**
 * Remembers what a name the request chose resolved to. An application that
 * resolves a host itself and then dials the address makes a connection
 * whose host the request never spelled; the address counts as chosen by the
 * request all the same. So does the mail server of a domain, which whoever
 * owns the domain can point at an internal host.
 */
function note(context: RequestContext, hostname: string, answer: unknown): void {
  // A service is asked for in front of the name: `_sip._tcp.example.com`.
  const source = steeredBy(context, hostname.replace(/^(?:_[^.]*\.)+/, ''));
  if (!source) return;
  for (const text of namesIn(answer)) noteSteered(context, 'redirects', { ...source, text });
  // A connection to a public address is never refused: those would only fill the list.
  for (const address of addressesOf(answer))
    if (net.isIP(address) && classifyHost(address) !== 'public')
      noteSteered(context, 'resolved', { ...source, text: address });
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

const METHODS =
  'lookup resolve resolve4 resolve6 resolveAny resolveMx resolveSrv resolveCname resolveNs'.split(
    ' ',
  );

/**
 * Follows names resolved with `dns.lookup` and `dns.resolve*`, in both APIs,
 * and with a `Resolver` of the application's own.
 */
export function watchResolver(): void {
  const targets = [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype];
  for (const name of METHODS) {
    for (const target of targets) patch(target, name);
  }
}
