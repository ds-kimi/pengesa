import { type App, chainsIn, type Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Step } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { membersOf } from '../../read/members.ts';
import { textsOf } from './routes/texts.ts';

/** The prefix in the options of Fastify's `register(plugin, { prefix: '/x' })`. */
export function prefixIn(module: Module, options: Span | undefined): string {
  if (!options || module.source.toks[options.from]?.v !== '{') return '';
  const span = membersOf(module.source, options.from).get('prefix');
  return (span && textsOf(module, { from: span.from + 2, to: span.to })[0]) ?? '';
}

/** The paths `step` places its arguments under, at least one: `use(['/v1', '/v2'], users)`. */
export function prefixesOf(module: Module, step: Step, args: readonly Span[]): string[] {
  if (step.name === 'register') return [prefixIn(module, args[1])];
  const [first] = args;
  // The first text of `addHook` names a moment, not a path.
  const texts = first && step.name !== 'addHook' ? textsOf(module, first, false) : [];
  return (texts.length ? texts : ['']).map((text) => text.replace(/\/?\*$/, ''));
}

/** `mount('/v1', users)` of `koa-mount`. */
export function mountedBy(
  app: App,
  module: Module,
  arg: Span,
): { router: Span; prefix: string } | undefined {
  const [chain] = chainsIn(module, { from: arg.from, to: arg.from });
  if (chain?.root.call === undefined) return undefined;
  const place = placeOf(app, module, { ...chain, steps: [] });
  if (!place || !('package' in place) || place.package !== 'koa-mount') return undefined;
  const [path, router] = argumentsOf(module.source, chain.root.call);
  const prefix = path && textsOf(module, path)[0];
  return router && prefix ? { router, prefix } : undefined;
}
