import type { App, Module } from '../../modules/load.ts';
import { firstIn } from '../../modules/within.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Span } from '../../read/expression.ts';

/** The text that starts at `from`, when nothing is added to it before `to`. */
function plainText({ source: { toks } }: Module, { from, to }: Span): string | undefined {
  return from === to && toks[from]?.k === 's' ? toks[from]?.v : undefined;
}

/** The text at `span`: written there, or in the constant it names. */
export function textAt(app: App, module: Module, span: Span | undefined): string | undefined {
  if (!span) return undefined;
  const written = plainText(module, span);
  if (written !== undefined) return written;
  const chain = firstIn(module, { from: span.from, to: span.from });
  if (!chain || chain.to !== span.to) return undefined;
  const place = placeOf(app, module, chain);
  if (!place || 'package' in place || place.rest.length) return undefined;
  const { decl, value } = place;
  const init = value ?? (decl.init === undefined ? undefined : { from: decl.init, to: decl.to });
  return init && plainText(place.module, init);
}
