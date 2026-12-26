import type { App, Module } from '../modules/load.ts';
import { declarationAt } from '../reach/inside/around.ts';
import { exported } from '../reach/resolve.ts';
import type { Span } from '../read/expression.ts';
import { lineAt, nodeAt, type Way } from './way.ts';

function action(module: Module, name: string, span: Span): Way {
  const { path: file } = module.source;
  const line = lineAt(module, span.from);
  const starts = [nodeAt(module, name, span)];
  return { kind: 'action', path: name, file, line, starts, before: [] };
}

/** The smallest named function around the token `at`, or the bare block when it has no name. */
function functionAround(module: Module, at: number): { name: string; span: Span } {
  const best = declarationAt(module, at);
  const { source } = module;
  const open = source.parent[at] as number;
  const block = { from: open, to: source.match[open] as number };
  // A component that holds an inline action is not the action.
  const own = best && block.to >= best.to - 1;
  const line = lineAt(module, at);
  return own && best
    ? { name: best.name, span: best }
    : { name: `${best?.name ?? 'action'} (line ${line})`, span: block };
}

/**
 * Server actions: a client can call each with any argument, like a route,
 * whatever the page that shows its form checked.
 */
export function actionWays(app: App, module: Module): Way[] {
  const { toks, parent } = module.source;
  if (module.directive === 'use server') {
    const found: Way[] = [];
    for (const [name, link] of module.exports) {
      const own =
        'local' in link ? module.decls.get(link.local)?.find(({ scope }) => !scope) : undefined;
      const target = own ? { module, decl: own } : exported(app, module, name);
      if (!target || 'package' in target || !target.decl) continue;
      // Handed on from a file that is one of actions too: listed there.
      if (target.module !== module && target.module.directive === 'use server') continue;
      const { decl } = target;
      found.push(action(target.module, name === 'default' ? decl.name : name, decl));
    }
    return found;
  }
  const inline: Way[] = [];
  toks.forEach(({ k, v }, i) => {
    if (k !== 's' || v !== 'use server' || toks[i - 1]?.v !== '{' || parent[i] === -1) return;
    const { name, span } = functionAround(module, i);
    inline.push(action(module, name, span));
  });
  return inline;
}
