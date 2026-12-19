import type { ClientAddress, FetchOptions } from '@pengesa/fetch';

// Only what pengesa reads from Hono's context. Written out instead of
// imported so the published types do not depend on Hono's, and one build
// fits Hono 4 and 5.

/** The part of Hono's `Context` pengesa uses. */
export interface HonoContext {
  req: { raw: Request };
  /** Bindings on Workers; the server or connection info on Node, Bun and Deno. */
  env?: unknown;
}

export type Next = () => Promise<void>;

/** A Hono middleware: pass it to `app.use`. */
export type Middleware = (c: HonoContext, next: Next) => Promise<Response | undefined>;

export interface HonoOptions extends FetchOptions {
  /**
   * Where the client is, when the platform says it in a way pengesa does
   * not read by itself, such as a header your own edge network sets and
   * strips from incoming requests.
   */
  clientIp?: (c: HonoContext) => ClientAddress | undefined;
}
