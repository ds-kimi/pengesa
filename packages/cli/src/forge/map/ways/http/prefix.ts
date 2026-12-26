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

/** The text a name such as `API` or `config.prefix` stands for: `use(API, users)`. */
function namedText(app: App, from: Module, span: Span): string[] {
  const chain = firstIn(from, { from: span.from, to: span.from });
  const isName = chain && chain.to === span.to && from.source.match[chain.to] === -1;
  const place = isName ? placeOf(app, from, chain) : undefined;
  if (!place || 'package' in place) return [];
  const { module, decl, value } = place;
  return value || decl.init !== undefined ? textsOf(module, value ?? decl, false) : [];
}

/** The paths `step` places its arguments under, at least one: `use(['/v1', '/v2'], users)`. */
export function prefixesOf(app: App, module: Module, step: Step, args: readonly Span[]): string[] {
  if (step.name === 'register') return [prefixIn(app, module, args[1])];
  const [first] = args;
  // The first text of `addHook` names a moment, not a path.
  const given = first && step.name !== 'addHook' ? textsOf(module, first, false) : [];
  const texts = given.length || !first || args.length < 2 ? given : namedText(app, module, first);
  return (texts.length ? texts : ['']).map((text) => text.replace(/\/?\*$/, ''));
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
