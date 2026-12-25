import type { App, Module } from '../../modules/load.ts';
import { reachOf } from '../../reach/reach.ts';
import type { Known, Node } from '../../reach/signature.ts';
import type { ForgeMap } from '../../types.ts';
import { nodeAt } from '../way.ts';
import { insideNext } from './root.ts';

/** `middleware.ts` or `proxy.ts`, which Next.js runs before the routes it matches. */
function nextProxy(app: App, module: Module): { file: string; matcher: string[] } | undefined {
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

interface Before {
  /** The whole file: what it does counts, whichever function does it. */
  whole: Node;
  proxy: ForgeMap['proxies'][number];
}

/** Every Next.js middleware of the app, with the checks of the caller it makes. */
export function proxiesOf(app: App, modules: readonly Module[], known: Known): Before[] {
  return modules.flatMap((module) => {
    const proxy = nextProxy(app, module);
    if (!proxy) return [];
    const whole = nodeAt(module, 'proxy', { from: 0, to: module.source.toks.length - 1 });
    return [{ whole, proxy: { ...proxy, checks: reachOf(app, [whole], known).checks } }];
  });
}
