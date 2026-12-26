import type { App, Module } from '../../modules/load.ts';
import { chainsIn } from '../../modules/within.ts';
import { type Place, placeOf } from '../../reach/follow.ts';
import { once } from '../../reach/inside/nearest.ts';
import type { Node } from '../../reach/signature.ts';
import type { Chain } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { textAt } from '../tools/name.ts';

/** The call of `guardTool` or `guardJob` that `chain` is, given where it leads. */
function guardAt(chain: Chain, place: Place | undefined): number | undefined {
  if (!place || !('package' in place) || !/^pengesa(?:\/|$)/.test(place.package)) return undefined;
  if (!/^guard(?:Tool|Job)$/.test(place.rest.at(-1) ?? place.name)) return undefined;
  return (chain.steps.at(-1) ?? chain.root).call;
}

/** A guard in some code, by the name it has there if that can be read, or what the code names. */
type Held = { guard: string | undefined } | { place: Place };

const held = new WeakMap<Span, Held[]>();

/** Asked again for every tool that names the same code, and for each time it does. */
function heldIn(app: App, module: Module, span: Span): Held[] {
  return once(held, span, () =>
    chainsIn(module, span).flatMap((chain): Held[] => {
      const place = placeOf(app, module, chain);
      const call = guardAt(chain, place);
      if (call !== undefined)
        return [{ guard: textAt(app, module, argumentsOf(module.source, call)[0]) }];
      return place ? [{ place }] : [];
    }),
  );
}

/**
 * The names under which pengesa runs the code of a tool or a job: `JOB /name`
 * in a detector is one of these, and never the name a server or a queue knows
 * it by. None when nothing guards it: a detector then never sees its calls.
 * Looks in the code itself and in what it names, `registerTool('a', {}, run)`,
 * and no further: a guard deeper down holds only a part of the work. One whose
 * name is only known at run time, in a function of the app, is taken for `name`.
 */
export function runsAs(app: App, starts: readonly Node[], name: string): string[] {
  const names = new Set<string>();
  const seen = new Set<Span>();
  for (const start of starts)
    for (const one of heldIn(app, start.module, start)) {
      if ('guard' in one) names.add(one.guard ?? name);
      else if (!('package' in one.place) && !seen.has(one.place.span)) {
        const { module, span } = one.place;
        seen.add(span);
        for (const inner of heldIn(app, module, span))
          if ('guard' in inner) names.add(inner.guard ?? name);
      }
    }
  return [...names];
}
