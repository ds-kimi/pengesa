import { type App, chainsIn, type Module } from '../../modules/load.ts';
import { type Place, placeOf } from '../../reach/follow.ts';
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
  const look = (module: Module, span: Span, named?: (place: Place) => void) => {
    for (const chain of chainsIn(module, span)) {
      const place = placeOf(app, module, chain);
      const call = guardAt(chain, place);
      if (call !== undefined)
        names.add(textAt(app, module, argumentsOf(module.source, call)[0]) ?? name);
      else if (place) named?.(place);
    }
  };
  for (const start of starts)
    look(start.module, start, (place) => {
      if (!('package' in place)) look(place.module, place.span);
    });
  return [...names];
}
