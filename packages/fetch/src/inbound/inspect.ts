import {
  type Decision,
  type Engine,
  type NormalizedRequest,
  normalizeRequest,
  type RequestLike,
} from '@pengesa/core';
import { requestLikeOf } from './read.ts';

/**
 * Where the client is, as the platform reports it. A string is an address
 * the platform guarantees. `socketIp` is the peer of the connection, which
 * the `trustProxy` setting may look past.
 */
export type ClientAddress = string | { platformIp?: string; socketIp?: string };

export interface Inspection {
  inspect(request: Request, address?: ClientAddress): Promise<Decision>;
  /** The request as last inspected, or read again (head and body) if it never was. */
  normalized(request: Request): Promise<NormalizedRequest>;
  /** What `inspect` read of `request`: head, address and body up to the cap. */
  read(request: Request): RequestLike | undefined;
}

/**
 * Inspection of Fetch requests by one engine. What was read of each request
 * is kept for the outbound check, which needs the same values, so the body
 * is read once.
 */
export function createInspection(engine: Engine, onError: (error: unknown) => void): Inspection {
  const seen = new WeakMap<Request, RequestLike>();
  const max = engine.config.maxBodyBytes;
  return {
    async inspect(request, address) {
      try {
        const where = typeof address === 'string' ? { platformIp: address } : (address ?? {});
        const head = await requestLikeOf(request, max, where.platformIp, onError);
        const like = { ...head, socketIp: where.socketIp };
        seen.set(request, like);
        return await engine.inspect(like);
      } catch (error) {
        onError(error);
        return { action: 'allow', findings: [], error: String((error as Error)?.message ?? error) };
      }
    },
    async normalized(request) {
      return normalizeRequest(
        seen.get(request) ?? (await requestLikeOf(request, max, undefined, onError)),
      );
    },
    read: (request) => seen.get(request),
  };
}
