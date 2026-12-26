import { accessChecks } from '../../../calls/auth.ts';
import type { App, Module } from '../../../modules/load.ts';
import { chainsIn } from '../../../modules/within.ts';
import type { Span } from '../../../read/expression.ts';
import { membersOf } from '../../../read/members.ts';

/** The checks named in `spans`, outside the handler itself. */
export function checksIn(app: App, module: Module, spans: Span[]): string[] {
  const found = spans.flatMap((span) => {
    const { toks } = module.source;
    const handler =
      toks[span.from]?.v === '{' ? membersOf(module.source, span.from).get('handler') : undefined;
    return chainsIn(module, span)
      .filter(({ at }) => !handler || at < handler.from || at > handler.to)
      .flatMap((chain) => accessChecks(app, module, chain, true));
  });
  return [...new Set(found)];
}
