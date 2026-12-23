import { PengesaError } from '@pengesa/core';
import type { GuardSession } from '../scope/types.ts';
import { checkCaller } from './caller/checks.ts';
import type { GuardLimiter } from './caller/limit.ts';
import type { RouteOptions } from './route.ts';
import { type InferOutput, type StandardSchema, validate } from './schema.ts';

export type RouteHandler<C, S, R> = (
  request: Request,
  context: C,
  input: InferOutput<S>,
) => R | Promise<R>;

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** What the schema reads: the body from a clone, so the handler can still read it. */
async function inputOf(request: Request): Promise<unknown> {
  // Many API clients put a JSON type on every call, a GET included: without a
  // body there is only the query. A type is written in any case, and
  // `request.json()` reads it all the same.
  const type = request.body ? (request.headers.get('content-type') ?? '').toLowerCase() : '';
  try {
    if (type.includes('json')) return await request.clone().json();
    if (type.includes('form')) return await request.clone().formData();
  } catch {
    // Any client can send a broken body: a refusal, not a crash of the app.
    const issues = [{ message: `the body cannot be read as ${type}` }];
    throw new PengesaError('PENGESA_INVALID_INPUT', 'Unreadable body', undefined, issues);
  }
  return Object.fromEntries(new URL(request.url).searchParams);
}

/** The checks, the schema and the handler of one call; a refusal becomes its response. */
export async function runRoute<C, R, S extends StandardSchema | undefined>(
  session: GuardSession,
  call: { request: Request; context: C; limiter: GuardLimiter | undefined },
  handler: RouteHandler<C, S, R>,
  options: RouteOptions<S>,
  refused: (error: unknown) => Response | undefined,
): Promise<R | Response> {
  const { request } = call;
  try {
    await checkCaller(session, {
      origin: !SAFE.has(request.method),
      allowedOrigins: options.allowedOrigins,
      limiter: call.limiter,
      auth: options.auth && (() => (options.auth as NonNullable<typeof options.auth>)(request)),
    });
    const input = options.schema
      ? await validate(options.schema, await inputOf(request))
      : undefined;
    return await handler(request, call.context, input as InferOutput<S>);
  } catch (error) {
    const answer = refused(error);
    if (answer) return answer;
    throw error;
  }
}
