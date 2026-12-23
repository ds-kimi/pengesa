import type { App, Module } from '../../modules/load.ts';
import type { Chain, Step } from '../../read/chains.ts';
import { argumentsOf } from '../../read/expression.ts';
import type { Mount } from './mounts.ts';
import { prefixIn } from './prefix.ts';
import { isBased } from './router/made.ts';
import { routerKey } from './router/router.ts';
import { textsOf } from './routes/texts.ts';

const ownKey = ({ source }: Module, { at }: Chain) => `${source.path}:${at}`;

/** The router that `chain` adds to: after `basePath()` it is a new one. */
export function keyIn(app: App, module: Module, chain: Chain): string | undefined {
  const key = routerKey(app, module, chain);
  return key && isBased(chain) ? ownKey(module, chain) : key;
}

/** The text given to `step`. */
function textIn(module: Module, step: Step | undefined): string | undefined {
  if (step?.call === undefined) return undefined;
  const [first] = argumentsOf(module.source, step.call);
  return first && textsOf(module, first)[0];
}

interface Bases {
  mounts: Mount[];
  bases: Map<string, string>;
}

/**
 * The path a router puts before its routes by itself: Hono's
 * `basePath('/api')`, Koa's `new Router({ prefix: '/api' })` and
 * `router.prefix('/api')`.
 */
export function readBase(app: App, module: Module, chain: Chain, { mounts, bases }: Bases): void {
  const own = ownKey(module, chain);
  const base = textIn(
    module,
    chain.steps.find(({ name }) => name === 'basePath'),
  );
  const prefix = textIn(
    module,
    chain.steps.find(({ name }) => name === 'prefix'),
  );
  const made = [chain.root, ...chain.steps].find(({ call }) => call !== undefined);
  const inOptions =
    // `Router({ prefix })` works without `new` too.
    (chain.made || made === chain.root) &&
    made?.call &&
    prefixIn(app, module, argumentsOf(module.source, made.call)[0]);
  if (!base && !prefix && !inOptions) return;
  const key = routerKey(app, module, chain);
  if (!key) return;
  if (base && key !== own)
    mounts.push({ parent: key, child: own, prefix: base, file: module.source.path, at: chain.at });
  else if (base) bases.set(own, base);
  else bases.set(key, `${prefix ?? ''}${bases.get(key) ?? ''}${inOptions || ''}`);
}
