// Entry for any framework that speaks the Fetch API (SvelteKit, React
// Router, Nuxt/h3, Astro, Workers, Bun, Deno). Edge-safe: no Node import.
import { VERSION } from '@pengesa/core';

export type {
  BlockedRequest,
  BlockedResponse,
  BlockResponder,
  Decision,
  PengesaConfig,
} from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export { type FetchOptions, type Guard, pengesa } from './guard.ts';
export type { ClientAddress } from './inbound/inspect.ts';
export { requestLikeOf } from './inbound/read.ts';
export { blockedFetchResponse } from './inbound/respond.ts';
export type { Fetch } from './outbound/fetch.ts';

/** Name of this part of pengesa, as shown by `pengesa doctor`. */
export const part: string = 'fetch';

/** Version of the engine this part was built with. */
export const engineVersion: string = VERSION;
