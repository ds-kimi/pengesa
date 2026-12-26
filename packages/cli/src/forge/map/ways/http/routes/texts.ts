import type { Module } from '../../../modules/load.ts';
import { argumentsOf, type Span } from '../../../read/expression.ts';

/** `'/v1' + path` and `Paths.show` as one text, with the names in parentheses. */
function joined({ source: { toks } }: Module, { from, to }: Span): string[] {
  let text = '';
  let name = '';
  const close = () => {
    if (name) text += `(${name})`;
    name = '';
  };
  for (const { k, v } of toks.slice(from, to + 1)) {
    if (k === 'w' || (v === '.' && name)) name += v;
    else if (k === 's' || v === '+') {
      close();
      if (k === 's') text += v;
    } else return [];
  }
  close();
  return [text];
}

/** The texts of a member: `url: '/x'`, or `url` written short. */
export function memberTexts(module: Module, { from, to }: Span): string[] {
  return textsOf(module, { from: from === to ? from : from + 2, to });
}

/** A list in a list in a list is no list of paths. */
const MAX_DEPTH = 5;

/** The paths an argument gives: a text, a list of texts, a pattern, or a name in parentheses. */
export function textsOf(module: Module, span: Span, names = true, depth = 0): string[] {
  const { source } = module;
  const { toks, match } = source;
  const { from, to } = span;
  const first = toks[from];
  if (first?.k === 'r') return [`/${first.v}/`];
  if (first?.v === '[' && match[from] === to)
    return depth > MAX_DEPTH
      ? []
      : argumentsOf(source, from).flatMap((item) => textsOf(module, item, names, depth + 1));
  if (first?.k === 'p' && first.v === '`')
    return [
      toks
        .slice(from + 1, to)
        .map(({ k, v }) => (k === 't' ? v : v === '${' ? ':' : k === 'w' ? v : ''))
        .join(''),
    ];
  if (first?.k === 's' && from === to) return [first.v];
  return names && (first?.k === 's' || first?.k === 'w') ? joined(module, span) : [];
}
