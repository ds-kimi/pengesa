import { type NormalizedRequest, normalizeRequest, type RequestLike } from '@pengesa/core';

type Parsed = (
  request: Request,
  like: RequestLike | undefined,
) => NormalizedRequest | Promise<NormalizedRequest>;

/**
 * Parses each request once: an application makes several calls for one, and a
 * body of 1 MB takes long. At once when `like` holds what was read of it;
 * otherwise `read` reads it, the first time.
 */
export function createParsed(read: (request: Request) => Promise<RequestLike>): Parsed {
  const early = new WeakMap<Request, Promise<RequestLike>>();
  const parsed = new WeakMap<RequestLike, NormalizedRequest>();
  const parse = (like: RequestLike): NormalizedRequest => {
    const request = parsed.get(like) ?? normalizeRequest(like);
    parsed.set(like, request);
    return request;
  };
  return (request, like) => {
    if (like) return parse(like);
    const reading = early.get(request) ?? read(request);
    early.set(request, reading);
    return reading.then(parse);
  };
}
