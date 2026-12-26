import type { App, Module } from '../../../modules/load.ts';
import { firstIn } from '../../../modules/within.ts';
import { placeOf } from '../../../reach/follow.ts';
import type { Step } from '../../../read/chains.ts';
import type { Span } from '../../../read/expression.ts';
import { prefixIn } from '../prefix.ts';
import { textsOf } from '../routes/texts.ts';

/** The text a name such as `API` or `config.prefix` stands for: `use(API, users)`. */
function namedText(app: App, from: Module, span: Span): string[] {
  const chain = firstIn(from, { from: span.from, to: span.from });
  const isName = chain && chain.to === span.to && from.source.match[chain.to] === -1;
  const place = isName ? placeOf(app, from, chain) : undefined;
  if (!place || 'package' in place) return [];
  const { module, decl, value } = place;
  return value || decl.init !== undefined ? textsOf(module, value ?? decl, false) : [];
}

/** True for a file whose routers are those of Hono. */
function isHono({ packages }: App, { imports }: Module): boolean {
  const isOne = (name: string) => /^(?:hono|@hono\/.+)(?:\/|$)/.test(name);
  if ([...imports.values()].some(({ spec }) => isOne(spec))) return true;
  const names = packages.flatMap(({ uses }) => Object.keys(uses));
  return names.some(isOne) && !names.some((name) => /^(?:express|fastify|koa)$/.test(name));
}

/** A path that arguments are placed under. `isExact`: without what is under it, as Hono takes a path with no `*`. */
export interface Prefix {
  path: string;
  isExact: boolean;
}

/** The paths `step` places its arguments under, at least one: `use(['/v1', '/v2'], users)`. */
export function prefixesOf(app: App, module: Module, step: Step, args: readonly Span[]): Prefix[] {
  if (step.name === 'register') return [{ path: prefixIn(app, module, args[1]), isExact: false }];
  const [first] = args;
  // The first text of `addHook` names a moment, not a path.
  const given = first && step.name !== 'addHook' ? textsOf(module, first, false) : [];
  const texts = given.length || !first || args.length < 2 ? given : namedText(app, module, first);
  return (texts.length ? texts : ['*']).map((text) => ({
    path: text.replace(/\/?\*$/, ''),
    isExact: !text.endsWith('*') && isHono(app, module),
  }));
}
