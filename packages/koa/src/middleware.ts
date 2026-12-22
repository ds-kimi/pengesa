import type { PengesaConfig } from '@pengesa/core';
import { currentContext, type InstallOptions, install } from '@pengesa/node';
import { handleRequest } from '@pengesa/node/internal';
import { serverRules } from '@pengesa/rules';
import { settleBlocked } from './blocked.ts';
import type { KoaContext, Middleware, Next } from './shapes.ts';

async function guarded(ctx: KoaContext, next: Next): Promise<void> {
  try {
    await next();
  } catch (error) {
    if (!settleBlocked(ctx, error)) throw error;
  }
}

// Runs the request layer itself when dispatch was not hooked, then keeps the
// rest of the chain inside the context it starts. The layer may wait for the
// body, so the outcome comes through its callbacks, not its return value.
function viaRequestLayer(ctx: KoaContext, next: Next): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const pass = () => {
      guarded(ctx, next).then(resolve, reject);
      return true;
    };
    // Refused by the request layer: the answer is written, Koa adds nothing.
    const refused = () => {
      ctx.respond = false;
      resolve();
    };
    handleRequest(ctx.req, ctx.res, pass, refused);
  });
}

/**
 * Installs pengesa and returns a middleware to mount first:
 *
 *     app.use(pengesa({ mode: 'monitor' }));
 *
 * Installing puts the request layer in front of the HTTP server and hooks
 * the sinks. The middleware turns a sink block into the 403 already sent
 * instead of a Koa error, and runs the request layer itself when dispatch
 * was not hooked. When pengesa was already installed, by a preload file for
 * example, that installation is kept: it gets the request rules if it had
 * none, and `config` is not read. Throws only
 * for an invalid configuration.
 */
export function pengesa(config: PengesaConfig = {}, options: InstallOptions = {}): Middleware {
  install(config, { ...options, rules: options.rules ?? serverRules });
  return function pengesa(ctx, next) {
    if (currentContext()) return guarded(ctx, next);
    return viaRequestLayer(ctx, next);
  };
}
