import type { PengesaConfig } from '@pengesa/core';
import { type InstallOptions, install } from '@pengesa/node';
import { serverRules } from '@pengesa/rules';
import { onRequest, preHandler } from './hooks.ts';
import { onRoute } from './route.ts';
import type { PengesaPlugin } from './shapes.ts';

/**
 * Installs pengesa and returns a Fastify plugin:
 *
 *     await app.register(pengesa({ mode: 'monitor' }));
 *
 * The plugin applies to the whole app, not only to the scope it is
 * registered in, as `fastify-plugin` would make it. Installing puts the
 * request layer in front of the HTTP server and hooks the sinks; the
 * plugin's hooks keep the request context through body parsing and do the
 * request layer's work when dispatch was not hooked. A block at a sink
 * answers 403 itself; routes added after the plugin end such a request
 * without passing it to Fastify's error handler. When pengesa was
 * already installed, by a preload file for example, that installation is
 * kept: it gets the request rules if it had none, and `config` is not read. Throws only for an invalid configuration.
 */
export function pengesa(config: PengesaConfig = {}, options: InstallOptions = {}): PengesaPlugin {
  install(config, { ...options, rules: options.rules ?? serverRules });
  const plugin: PengesaPlugin = (instance, _options, done) => {
    instance.addHook('onRequest', onRequest);
    instance.addHook('preHandler', preHandler);
    instance.addHook('onRoute', onRoute);
    done();
  };
  // What `fastify-plugin` sets, without depending on it: the hooks reach
  // every route instead of staying inside the plugin's own scope.
  Object.assign(plugin, {
    [Symbol.for('skip-override')]: true,
    [Symbol.for('fastify.display-name')]: 'pengesa',
  });
  return plugin;
}
