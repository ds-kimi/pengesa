import type { IncomingMessage, ServerResponse } from 'node:http';

// Written against Node's own request and response rather than Express's
// types, so `pengesa/express` neither pulls `@types/express` into the
// application nor ties its types to one Express major. Express's `Request`
// and `Response` extend these, so the functions below fit `app.use`.

/** Express's `next`. */
export type Next = (error?: unknown) => void;

/** A middleware as `app.use` takes it. */
export type Middleware = (req: IncomingMessage, res: ServerResponse, next: Next) => void;

/** An error middleware: Express recognises one by its four parameters. */
export type ErrorMiddleware = (
  error: unknown,
  req: IncomingMessage,
  res: ServerResponse,
  next: Next,
) => void;
