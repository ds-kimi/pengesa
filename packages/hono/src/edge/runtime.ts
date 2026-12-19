import type { Fetch } from '@pengesa/fetch';
import type { Runtime } from '../middleware.ts';

/** No dispatch hook and no sink context on these runtimes: the middleware does it all. */
export const edgeRuntime: Runtime = {
  inspected: () => false,
  run: (_c, next) => next(),
};

/** The runtime's own `fetch`, looked up at call time so a later polyfill is used. */
export const platformFetch: Fetch = (input, init) => globalThis.fetch(input, init);
