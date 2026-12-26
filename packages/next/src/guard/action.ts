import { splitArgs } from '../scope/args.ts';
import type { Scope } from '../scope/types.ts';
import { type AuthResult, checkCaller } from './caller/checks.ts';
import { type GuardRateLimit, rateLimiter } from './caller/limit.ts';
import { type Refusal, refusalOf } from './refusal.ts';
import { type InferOutput, type StandardSchema, validate } from './schema.ts';

export interface ActionOptions<F = never> {
  /**
   * Called before the action; falsy refuses the call with `PENGESA_UNAUTHORIZED`.
   * Return the user (an object with `id`) to name it, as `setUser` does.
   */
  auth?: () => AuthResult | Promise<AuthResult>;
  rateLimit?: GuardRateLimit;
  /** Hosts besides the app's own that may call the action, such as `'app.example.com'`. */
  allowedOrigins?: readonly string[];
  /**
   * What to return when the guard refuses the call. Without it the refusal
   * is thrown, and Next shows its error page.
   */
  onRefused?: (refusal: Refusal) => F | Promise<F>;
}

type Action<S, R> = (input: InferOutput<S>, ...before: unknown[]) => Promise<R>;

export type GuardAction = {
  <S extends StandardSchema, R, F = never>(
    schema: S,
    action: Action<S, R>,
    options?: ActionOptions<F>,
  ): (...args: unknown[]) => Promise<R | F>;
  <R, F = never>(
    action: Action<undefined, R>,
    options?: ActionOptions<F>,
  ): (...args: unknown[]) => Promise<R | F>;
};

/** Reads the two call forms: `(schema, action, options)` and `(action, options)`. */
function readCall(parts: unknown[]): {
  schema: StandardSchema | undefined;
  action: Action<unknown, unknown>;
  options: ActionOptions<unknown>;
} {
  // A schema can be called too: arktype makes them so.
  if (typeof parts[0] === 'function' && !('~standard' in parts[0]))
    return { schema: undefined, action: parts[0] as never, options: (parts[1] ?? {}) as never };
  return {
    schema: parts[0] as never,
    action: parts[1] as never,
    options: (parts[2] ?? {}) as never,
  };
}

/** Builds `guardAction` for one runtime. */
export function createGuardAction(scope: Scope): GuardAction {
  return ((...parts: unknown[]) => {
    const { schema, action, options } = readCall(parts);
    const limiter = rateLimiter(options.rateLimit, `action.${action.name || 'anonymous'}`);
    const checks = { allowedOrigins: options.allowedOrigins, limiter, auth: options.auth };
    return async (...args: unknown[]) => {
      try {
        return await scope.action(args, (session) => {
          const run = async () => {
            await checkCaller(session, checks);
            const { input, before } = splitArgs(args);
            return action(await validate(schema, input), ...before);
          };
          return limiter ? limiter.watch(session, run) : run();
        });
      } catch (error) {
        const refusal = options.onRefused ? refusalOf(error) : undefined;
        if (!refusal || !options.onRefused) throw error;
        return options.onRefused(refusal);
      }
    };
  }) as GuardAction;
}
