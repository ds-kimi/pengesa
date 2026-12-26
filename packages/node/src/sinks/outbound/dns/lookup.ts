import dns from 'node:dns';
import { classifyHost } from '@pengesa/core';
import type { RequestContext } from '../../../context/context.ts';
import { checkOutbound, isHere } from '../check.ts';

type Callback = (error: Error | null, address?: unknown, family?: number) => void;
export type Lookup = (hostname: string, options: unknown, callback: Callback) => void;

/**
 * The addresses in an answer of `lookup` or `resolve4`, in either API. With
 * `all: true`, which Happy Eyeballs asks for, the answer is a list.
 */
export function addressesOf(answer: unknown): string[] {
  const list = Array.isArray(answer) ? answer : [answer];
  return list
    .map((entry) => (typeof entry === 'string' ? entry : (entry as { address?: unknown })?.address))
    .filter((address): address is string => typeof address === 'string');
}

/**
 * The resolver for one connection made on behalf of `context`. It resolves
 * as the connection would have, then checks every address of the answer
 * before the socket gets any of them. The verdict is on the address that is
 * dialled, at the moment it is dialled, so a name that answers with a public
 * address to a validation step and a private one here is still refused.
 */
export function checkedLookup(
  original: Lookup | undefined,
  context: RequestContext,
  target: { host: string; port: number | undefined },
): Lookup {
  const resolve = original ?? (dns.lookup as unknown as Lookup);
  return (hostname, options, callback) =>
    resolve(hostname, options, (error, answer, family) => {
      if (error) return callback(error, answer, family);
      // The socket may dial any address of the answer, so one that is not
      // public decides for all of them, and the answer is reported once.
      const addresses = addressesOf(answer);
      const inside = addresses.filter((a) => classifyHost(a) !== 'public');
      // The application may call itself: beside its own address, another one decides.
      const address = inside.find((a) => !isHere(context, a)) ?? inside[0] ?? addresses[0];
      const blocked = address && checkOutbound(context, { ...target, address }, addresses);
      return blocked ? callback(blocked) : callback(null, answer, family);
    });
}
