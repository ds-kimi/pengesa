import { createGuardAction, type GuardAction } from './guard/action.ts';
import { createGuardRoute, type GuardRoute } from './guard/route.ts';
import { createWithPengesa, type WithPengesa } from './proxy/with-pengesa.ts';
import { nodeScope } from './scope/node/scope.ts';
import { seenAtDispatch } from './scope/node/seen.ts';

export type { BlockedRequest, BlockedResponse, BlockResponder, PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export {
  guard,
  guardJob,
  guardTool,
  hookReport,
  type InstallOptions,
  setTenant,
  setUser,
  untrusted,
  withoutTenant,
} from '@pengesa/node';
export type { ActionOptions, GuardAction } from './guard/action.ts';
export type { GuardRateLimit } from './guard/caller/limit.ts';
export type { Refusal } from './guard/refusal.ts';
export type { GuardRoute, RouteOptions } from './guard/route.ts';
export type { StandardSchema } from './guard/schema.ts';
export { engineVersion, part } from './part.ts';
export type { ProxyHandler, ProxyOptions, WithPengesa } from './proxy/with-pengesa.ts';
export { register } from './register.ts';

/**
 * Wraps a server action: origin check, optional rate limit and `auth`
 * callback, then input validation with any Standard Schema (zod, valibot,
 * arktype). Sinks the action reaches are checked for its request.
 *
 *     export const rename = guardAction(z.object({ name: z.string() }), async ({ name }) => {...});
 */
export const guardAction: GuardAction = createGuardAction(nodeScope);

/**
 * Wraps a route handler with the same checks as `guardAction`. Where
 * pengesa could not see the request at dispatch (a platform whose HTTP
 * server cannot be hooked), it runs the request layer here and starts the
 * context the sinks read; a block at a sink answers 403 instead of 500.
 */
export const guardRoute: GuardRoute = createGuardRoute(nodeScope);

/**
 * Runs the request layer in `proxy.ts` / `middleware.ts`, then your own
 * handler if you pass one. On a Node server the request layer already ran
 * at dispatch, with the configuration of `register()`: here it only calls
 * your handler, and reports once what `config` asks for that is not in use.
 */
export const withPengesa: WithPengesa = createWithPengesa(seenAtDispatch);
