import {
  ALLOW,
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
  /** The request as last inspected, at once; or read now (head and body) if it never was. */
  normalized(request: Request): NormalizedRequest | Promise<NormalizedRequest>;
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
  const early = new WeakMap<Request, Promise<RequestLike>>();
  const parsed = new WeakMap<RequestLike, NormalizedRequest>();
  const { maxBodyBytes: max, mode } = engine.config;
  // An application makes several calls for one request, and a body of 1 MB takes long to parse.
  const parse = (like: RequestLike): NormalizedRequest => {
    const request = parsed.get(like) ?? normalizeRequest(like);
    parsed.set(like, request);
    return request;
  };
  return {
    async inspect(request, address) {
      // Switched off, it must not hold the request until its body is there.
      if (mode === 'off') return ALLOW;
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
    normalized(request) {
      const like = seen.get(request);
      if (like) return parse(like);
      const reading = early.get(request) ?? requestLikeOf(request, max, undefined, onError);
      early.set(request, reading);
      return reading.then(parse);
    },
    read: (request) => seen.get(request),
  };
}
