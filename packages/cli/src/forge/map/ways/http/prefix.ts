import type { App, Module } from '../../modules/load.ts';
import { firstIn } from '../../modules/within.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Step } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { membersOf } from '../../read/members.ts';
import { objectAt } from './routes/object.ts';
import { memberTexts, textsOf } from './routes/texts.ts';

/** The prefix in the options of Fastify's `register(plugin, { prefix: '/x' })`. */
export function prefixIn(app: App, from: Module, options: Span | undefined): string {
  const { module, first } = objectAt(app, from, options) ?? {};
  const span = module && first && membersOf(module.source, first.from).get('prefix');
  return (span && memberTexts(module, span)[0]) ?? '';
}

/** `mount('/v1', users)` of `koa-mount`. */
export function mountedBy(
  app: App,
  module: Module,
  arg: Span,
): { router: Span; prefix: string } | undefined {
  const chain = firstIn(module, { from: arg.from, to: arg.from });
  if (chain?.root.call === undefined) return undefined;
  const place = placeOf(app, module, { ...chain, steps: [] });
  if (!place || !('package' in place) || place.package !== 'koa-mount') return undefined;
  const [path, router] = argumentsOf(module.source, chain.root.call);
  const prefix = path && textsOf(module, path)[0];
  return router && prefix ? { router, prefix } : undefined;
}

/** What `step` is given, each of a list by itself: `use('/x', [requireUser, users])`. */
export function takenBy({ source }: Module, step: Step): Span[] {
  return argumentsOf(source, step.call as number).flatMap((arg, i) =>
    i > 0 && source.toks[arg.from]?.v === '[' ? argumentsOf(source, arg.from) : [arg],
  );
}
