import type { App, Module } from '../../modules/load.ts';
import { insideNext } from './root.ts';

/** `middleware.ts` or `proxy.ts`, which Next.js runs before the routes it matches. */
export function nextProxy(
  app: App,
  module: Module,
): { file: string; matcher: string[] } | undefined {
  const { path, toks } = module.source;
  const own = insideNext(app, module);
  if (own === undefined || !/^(?:src\/)?(?:middleware|proxy)\.[jt]s$/.test(own)) return undefined;
  const at = toks.findIndex(({ v }, i) => v === 'matcher' && toks[i + 1]?.v === ':');
  const matcher: string[] = [];
  if (at >= 0) {
    const end = Math.max(at + 2, module.source.match[at + 2] as number);
    for (let i = at + 2; i <= end; i++) {
      // In `{ source: '/x', has: [{ key: 'k' }] }` only the source is a path.
      const isPath = toks[i - 1]?.v !== ':' || i === at + 2 || toks[i - 2]?.v === 'source';
      if (toks[i]?.k === 's' && isPath) matcher.push(toks[i]?.v as string);
    }
  }
  return { file: path, matcher };
}
