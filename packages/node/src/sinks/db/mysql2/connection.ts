import { AsyncResource } from 'node:async_hooks';
import { type AnyMethod, standIn } from '../../patched.ts';

type Callback = (error: unknown, connection: unknown, ...rest: unknown[]) => unknown;

/**
 * Wraps a pool's `getConnection` so the callback keeps the context of the
 * request that asked. A callback that waited in the pool's queue otherwise
 * runs in the context of whichever request released a connection, and its
 * queries would be compared with that other request. `onConnection` sees
 * every connection handed out.
 */
export function wrapGetConnection(
  original: AnyMethod,
  onConnection: (connection: unknown) => void,
): AnyMethod {
  return standIn(function getConnection(this: unknown, ...args: unknown[]) {
    const last = args.length - 1;
    const callback = args[last];
    if (typeof callback !== 'function') return original.apply(this, args);
    const bound = AsyncResource.bind(callback as Callback);
    args[last] = (error: unknown, connection: unknown, ...rest: unknown[]) => {
      if (connection) onConnection(connection);
      return bound(error, connection, ...rest);
    };
    return original.apply(this, args);
  }, original);
}
