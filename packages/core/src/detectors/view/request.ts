import type { NormalizedRequest } from '../../request/types.ts';
import type { DetectorRequest } from '../types.ts';
import { byName, parseBody } from './body/fields.ts';

type Shared = Pick<DetectorRequest, 'query' | 'headers' | 'cookies' | 'body'>;

const shared = new WeakMap<NormalizedRequest, Shared>();

/** Adds a property that is computed when it is first read. */
function lazy(target: object, name: keyof Shared, make: () => unknown): void {
  let made: { value: unknown } | undefined;
  Object.defineProperty(target, name, {
    enumerable: true,
    get: () => {
      made ??= { value: make() };
      return made.value;
    },
  });
}

/** What does not depend on the detector, parsed once per request. */
function sharedOf(request: NormalizedRequest): Shared {
  let known = shared.get(request);
  if (!known) {
    const parts = {};
    lazy(parts, 'query', () => byName(request.query));
    lazy(parts, 'headers', () => Object.fromEntries(request.headers));
    // The first of two cookies with one name is the one frameworks read.
    lazy(parts, 'cookies', () => Object.fromEntries([...request.cookies].reverse()));
    lazy(parts, 'body', () => parseBody(request));
    known = parts as Shared;
    shared.set(request, known);
  }
  return known;
}

/**
 * The request as a detector sees it. Parsed on first use, so a detector
 * that only looks at the path costs no parsing of the body.
 */
export function requestView(
  request: NormalizedRequest,
  ip: string | undefined,
  params: Readonly<Record<string, string>> = {},
): DetectorRequest {
  const { method, path } = request;
  const own = { method, path, params: { ...params, ...request.params }, ip };
  return Object.assign(Object.create(sharedOf(request)) as Shared, own);
}
