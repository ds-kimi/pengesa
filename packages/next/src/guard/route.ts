import type { Scope } from '../scope/types.ts';
import type { AuthResult } from './caller/checks.ts';
import { type GuardRateLimit, rateLimiter } from './caller/limit.ts';
import { refusalOf } from './refusal.ts';
import { type RouteHandler, runRoute } from './run-route.ts';
import type { StandardSchema } from './schema.ts';

export interface RouteOptions<S extends StandardSchema | undefined = undefined> {
  /** Validates the JSON or form body, or the query of a request without one. */
  schema?: S;
  /**
   * Called before the handler; falsy answers 401. Return the user (an
   * object with `id`) to name it for events, `deny.users` and user rate limits.
   */
  auth?: (request: Request) => AuthResult | Promise<AuthResult>;
  rateLimit?: GuardRateLimit;
  /** Hosts besides the app's own that may send unsafe methods to this route. */
  allowedOrigins?: readonly string[];
}

function json(status: number, body: object): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

/** The response for a refused call; undefined when the error is not a refusal. */
function refusedResponse(scope: Scope, request: Request, error: unknown): Response | undefined {
  const refusal = refusalOf(error);
  if (!refusal) return undefined;
  if (refusal.code === 'PENGESA_UNAUTHORIZED') return json(401, { error: 'unauthorized' });
  if (refusal.code === 'PENGESA_INVALID_INPUT')
    return json(400, { error: 'invalid input', issues: refusal.issues ?? [] });
  return scope.blocked(request, refusal.ruleId, refusal.retry);
}

export type GuardRoute = <C, R, S extends StandardSchema | undefined = undefined>(
  handler: RouteHandler<C, S, R>,
  options?: RouteOptions<S>,
) => (request: Request, context: C) => Promise<R | Response>;

/** Builds `guardRoute` for one runtime. */
export function createGuardRoute(scope: Scope): GuardRoute {
  return (handler, options = {}) => {
    const limiter = rateLimiter(options.rateLimit, `route.${handler.name || 'anonymous'}`);
    return (request, context) =>
      scope.route(request, (session) => {
        const call = { request, context, limiter };
        const run = () =>
          runRoute(session, call, handler, options, (error) =>
            refusedResponse(scope, request, error),
          );
        return limiter ? limiter.watch(session, run) : run();
      });
  };
}
