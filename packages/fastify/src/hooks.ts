import type { IncomingMessage } from 'node:http';
import { currentContext, type RequestContext, runWithContext } from '@pengesa/node';
import { handleRequest } from '@pengesa/node/internal';
import type { Hook } from './shapes.ts';

const contexts = new WeakMap<IncomingMessage, RequestContext>();

/**
 * Takes the context dispatch started, or starts one and runs the request
 * layer when dispatch was not hooked. A request the request layer blocks
 * is answered with a 403 and handed over (`hijack`) so Fastify sends
 * nothing more.
 */
export const onRequest: Hook = (request, reply, done) => {
  const existing = currentContext();
  if (existing) {
    contexts.set(request.raw, existing);
    return done();
  }
  const proceed = () => {
    const started = currentContext();
    if (started) contexts.set(request.raw, started);
    done();
    return true;
  };
  handleRequest(request.raw, reply.raw, proceed, () => reply.hijack());
};

/**
 * Puts the context back before the handler. Fastify reads the body from
 * stream events, whose callbacks run outside the request's async context,
 * so the handler of a request with a body would otherwise reach the sinks
 * with no context and go unchecked.
 */
export const preHandler: Hook = (request, _reply, done) => {
  const context = contexts.get(request.raw);
  if (!context || currentContext() === context) return done();
  runWithContext(context, () => done());
};
