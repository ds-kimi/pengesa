import type { IncomingMessage, ServerResponse } from 'node:http';

// The few parts of Fastify the plugin touches, written out so that
// `pengesa/fastify` does not tie its types to one Fastify major or need
// Fastify's types to compile. Fastify 4 and 5 both fit.

export interface FastifyRequestLike {
  raw: IncomingMessage;
}

export interface FastifyReplyLike {
  raw: ServerResponse;
  hijack(): unknown;
}

export type HookDone = (error?: Error) => void;

export type Hook = (request: FastifyRequestLike, reply: FastifyReplyLike, done: HookDone) => void;

export interface RouteOptionsLike {
  handler?: unknown;
}

export interface FastifyLike {
  addHook(name: 'onRequest' | 'preHandler', hook: Hook): unknown;
  addHook(name: 'onRoute', hook: (route: RouteOptionsLike) => void): unknown;
}

/** A plugin as `fastify.register` takes it. */
export type PengesaPlugin = (instance: FastifyLike, options: unknown, done: () => void) => void;
