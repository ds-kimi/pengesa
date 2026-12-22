import type { IncomingMessage, ServerResponse } from 'node:http';
import { blockedError } from '@pengesa/core';
import type { Guard } from '@pengesa/fetch';
import { currentContext, runWithContext } from '@pengesa/node';
import { createContext, detectRequest, getRuntime } from '@pengesa/node/internal';
import type { Continue } from '../middleware.ts';

interface NodeEnv {
  incoming?: IncomingMessage;
  outgoing?: ServerResponse;
}

/**
 * Runs the rest of the chain inside a sink context. It is only needed when
 * dispatch was not hooked (`hooks.dispatch: false`): otherwise the context
 * exists already and was started before Hono saw the request. The body the
 * request layer read is handed over, since the app's own read of it goes
 * through a stream pengesa does not watch in that case.
 */
export function continueInContext(guard: Guard): Continue {
  return async (c, next) => {
    const env = (c.env ?? {}) as NodeEnv;
    if (currentContext() || !env.incoming || !env.outgoing) return next();
    const context = createContext(env.incoming, env.outgoing);
    const read = guard.read(c.req.raw);
    if (read?.body !== undefined) {
      const bytes = Buffer.from(read.body);
      context.body.chunks.push(bytes);
      context.body.bytes = bytes.length;
      context.body.truncated = read.bodyTruncated ?? false;
    }
    const runtime = getRuntime();
    const refused = runtime && detectRequest(runtime, context);
    if (refused) throw blockedError(refused.ruleId, refused.reason);
    return runWithContext(context, next);
  };
}
