import type { Scope } from '../scope/types.ts';
import { type AuthResult, checkCaller } from './caller/checks.ts';
import { type GuardRateLimit, rateLimiter } from './caller/limit.ts';
import { refusalOf } from './refusal.ts';
import { type InferOutput, type StandardSchema, validate } from './schema.ts';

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

type Handler<C, S, R> = (request: Request, context: C, input: InferOutput<S>) => R | Promise<R>;

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** What the schema reads: the body from a clone, so the handler can still read it. */
async function inputOf(request: Request): Promise<unknown> {
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('json')) return request.clone().json();
  if (type.includes('form')) return request.clone().formData();
  return Object.fromEntries(new URL(request.url).searchParams);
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
  handler: Handler<C, S, R>,
  options?: RouteOptions<S>,
) => (request: Request, context: C) => Promise<R | Response>;

/** Builds `guardRoute` for one runtime. */
export function createGuardRoute(scope: Scope): GuardRoute {
  return (handler, options = {}) => {
    const limiter = rateLimiter(options.rateLimit, `route.${handler.name || 'anonymous'}`);
    return (request, context) =>
      scope.route(request, async (session) => {
        try {
          await checkCaller(session, {
            origin: !SAFE.has(request.method),
            allowedOrigins: options.allowedOrigins,
            limiter,
            auth:
              options.auth && (() => (options.auth as NonNullable<typeof options.auth>)(request)),
          });
          const input = options.schema
            ? await validate(options.schema, await inputOf(request))
            : undefined;
          return await handler(request, context, input as never);
        } catch (error) {
          const refused = refusedResponse(scope, request, error);
          if (refused) return refused;
          throw error;
        }
      });
  };
}
