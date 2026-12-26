import type { App, Module } from '../../../modules/load.ts';
import { firstIn } from '../../../modules/within.ts';
import { placeOf } from '../../../reach/follow.ts';
import type { Step } from '../../../read/chains.ts';
import type { Span } from '../../../read/expression.ts';
import { membersOf } from '../../../read/members.ts';
import { checksIn } from './checks.ts';
import type { OwnRoute } from './routes.ts';
import { memberTexts } from './texts.ts';

/** The object a call is given: written there, or behind a name such as `showUser`. */
export function objectAt(
  app: App,
  module: Module,
  given: Span | undefined,
): { module: Module; first: Span } | undefined {
  const isObject = (there: Module, { from }: Span) => there.source.toks[from]?.v === '{';
  if (!given || isObject(module, given)) return given && { module, first: given };
  const chain = firstIn(module, given);
  const place =
    chain && chain.at === given.from && chain.to >= given.to && placeOf(app, module, chain);
  if (!place || 'package' in place) return undefined;
  const first = place.value ?? place.span;
  return isObject(place.module, first) ? { module: place.module, first } : undefined;
}

/** Fastify's `route({ method, url, handler })`. */
export function asObject(
  app: App,
  from: Module,
  step: Step,
  [given]: Span[],
): OwnRoute | undefined {
  const { module, first } = objectAt(app, from, given) ?? {};
  if (!module || !first) return undefined;
  const members = membersOf(module.source, first.from);
  const value = (name: string) => {
    const span = members.get(name);
    return span ? memberTexts(module, span) : [];
  };
  const paths = [...value('url'), ...value('path')];
  if (!paths.length || !members.has('handler')) return undefined;
  const checks = checksIn(app, module, [first]);
  return { methods: value('method'), paths, line: step.line, code: first, checks, module };
}
