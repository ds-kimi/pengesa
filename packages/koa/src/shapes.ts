import type { IncomingMessage, ServerResponse } from 'node:http';

// Written against the few context fields pengesa reads rather than Koa's
// types, so `pengesa/koa` neither pulls `@types/koa` into the application
// nor ties its types to one Koa major. Koa 2 and 3 contexts both fit.

/** The parts of Koa's context the middleware uses. */
export interface KoaContext {
  req: IncomingMessage;
  res: ServerResponse;
  /** Set to false when pengesa has answered, so Koa writes nothing more. */
  respond?: boolean;
}

/** Koa's `next`. */
export type Next = () => Promise<unknown>;

/** A middleware as `app.use` takes it. */
export type Middleware = (ctx: KoaContext, next: Next) => Promise<void>;
