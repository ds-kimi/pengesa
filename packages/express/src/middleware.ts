import type { PengesaConfig } from '@pengesa/core';
import { currentContext, type InstallOptions, install } from '@pengesa/node';
import { handleRequest } from '@pengesa/node/internal';
import { serverRules } from '@pengesa/rules';
import type { Middleware } from './shapes.ts';

/**
 * Installs pengesa and returns a middleware to mount first:
 *
 *     app.use(pengesa({ mode: 'monitor' }));
 *
 * Installing puts the request layer in front of the HTTP server and hooks
 * the sinks, so the middleware usually only passes the request on. It
 * does the work itself when dispatch was not hooked (`hooks.dispatch:
 * false`, or a server that is not Node's): it runs the request layer and
 * starts the context the sinks read. When pengesa was already installed,
 * by a preload file for example, that installation is kept: it gets
 * the request rules if it had none, and `config` is not read. Throws only for an invalid configuration.
 */
export function pengesa(config: PengesaConfig = {}, options: InstallOptions = {}): Middleware {
  install(config, { ...options, rules: options.rules ?? serverRules });
  return function pengesa(req, res, next) {
    if (currentContext()) return next();
    handleRequest(req, res, () => {
      next();
      return true;
    });
  };
}
