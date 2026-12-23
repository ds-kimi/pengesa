// Entry for Edge runtimes (proxy/middleware, Edge route handlers). Must not
// import Node code: an Edge bundle that pulls in a Node builtin fails to build
// or warns on every deploy.
import type { PengesaConfig } from '@pengesa/core';
import { createGuardAction, type GuardAction } from './guard/action.ts';
import { createGuardRoute, type GuardRoute } from './guard/route.ts';
import { createWithPengesa, type WithPengesa } from './proxy/with-pengesa.ts';
import { edgeScope } from './scope/edge.ts';

export type { BlockedRequest, BlockedResponse, BlockResponder, PengesaConfig } from '@pengesa/core';
export { isBlockedError } from '@pengesa/core';
export type { ActionOptions, GuardAction } from './guard/action.ts';
export type { GuardRateLimit } from './guard/caller/limit.ts';
export type { Refusal } from './guard/refusal.ts';
export type { GuardRoute, RouteOptions } from './guard/route.ts';
export type { StandardSchema } from './guard/schema.ts';
export { engineVersion, part } from './part.ts';
export type { ProxyHandler, ProxyOptions, WithPengesa } from './proxy/with-pengesa.ts';

/**
 * On the Edge runtime there is no HTTP server to stand in front of and no
 * sink to hook, so this does nothing. It exists so that one
 * `instrumentation.ts` works for both runtimes.
 */
export function register(_config: PengesaConfig = {}, _options: object = {}): void {}

/** On the Edge runtime no database driver runs; returns its argument. */
export function guard<T extends object>(db: T): T {
  return db;
}

/** On the Edge runtime no sink is hooked, so a job is only run; see `pengesa/next`. */
export function guardJob<A extends unknown[], R>(
  _name: string,
  handler: (...args: A) => R,
): (...args: A) => R {
  return handler;
}

/** On the Edge runtime no sink is hooked, so a tool is only run; see `pengesa/next`. */
export function guardTool<A extends unknown[], R>(
  _name: string,
  handler: (...args: A) => R,
): (...args: A) => R {
  return handler;
}

/** On the Edge runtime no sink is hooked; returns its argument. */
export function untrusted<T>(value: T): T {
  return value;
}

/** `guardAction` on Edge: schema and `auth` only, see `pengesa/next`. */
export const guardAction: GuardAction = createGuardAction(edgeScope);

/** `guardRoute` on Edge: schema and `auth` only, see `pengesa/next`. */
export const guardRoute: GuardRoute = createGuardRoute(edgeScope);

/** Runs the request layer in `proxy.ts` / `middleware.ts`, then your own handler. */
export const withPengesa: WithPengesa = createWithPengesa(() => false);
