import { PengesaError } from '../../errors.ts';
import { KNOWN_KEYS } from '../types.ts';

const NOT_CALLED =
  'pengesa was given an object that is not a configuration. Call it where you mount it: app.use(pengesa({ ... })), or app.register(pengesa({ ... })) in Fastify';

/**
 * One problem for each key of the configuration that pengesa does not know.
 * Throws for a request, an app or a context, which a framework passes to a
 * plugin that was not called: listing the keys of those explains nothing.
 */
export function unknownKeys(raw: object): string[] {
  const unknown = Object.keys(raw).filter((key) => !KNOWN_KEYS.has(key));
  const proto: unknown = Object.getPrototypeOf(raw);
  // The `Object` of another realm makes plain objects as well.
  const plain = proto === null || Object.getPrototypeOf(proto) === null;
  if (unknown.length && !plain) throw new PengesaError('PENGESA_CONFIG', NOT_CALLED);
  return unknown.map((key) => `unknown option "${key}"`);
}
