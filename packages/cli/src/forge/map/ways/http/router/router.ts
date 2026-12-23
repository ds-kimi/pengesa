import type { App, Module } from '../../../modules/load.ts';
import { placeOf } from '../../../reach/follow.ts';
import type { Chain } from '../../../read/chains.ts';
import { assignedTo, madeAt } from './made.ts';
import { asParameter } from './parameters.ts';

/**
 * What identifies the router `chain` starts from: the place it is made, or
 * the parameter it comes as. Undefined when it is not one.
 */
export function routerKey(app: App, module: Module, chain: Chain, depth = 0): string | undefined {
  const { root, steps, at } = chain;
  // `register(async (app) => { app.get(…) })`: not the `app` of the file.
  const given = asParameter(module, root.name, at);
  if (given && (!steps[0] || steps[0].call !== undefined)) return given;
  const place = placeOf(app, module, { ...chain, steps: [] });
  const key = place && madeAt(app, module, place, at, depth);
  if (key) return key;
  if (!place) {
    const own = assignedTo(app, module, root.name, depth) ?? given;
    if (own) return own;
  }
  // `this.app.get(…)`, `routes.users`: the router is a member.
  const [first] = steps;
  if (!first || first.call !== undefined || (place && 'package' in place)) return undefined;
  const member = placeOf(app, module, { ...chain, steps: [first] });
  return member && madeAt(app, module, member, at, depth);
}
