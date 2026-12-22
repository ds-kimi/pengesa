import type { Module } from './modules/load.ts';

/** `middleware.ts` or `proxy.ts`, which Next.js runs before the routes it matches. */
export function nextProxy(module: Module): { file: string; matcher: string[] } | undefined {
  const { path, toks } = module.source;
  const { dir, uses } = module.package ?? { dir: '', uses: {} as Record<string, string> };
  const own = dir ? path.slice(dir.length + 1) : path;
  if (!uses.next || !/^(?:src\/)?(?:middleware|proxy)\.[jt]s$/.test(own)) return undefined;
  const at = toks.findIndex(({ v }, i) => v === 'matcher' && toks[i + 1]?.v === ':');
  const matcher: string[] = [];
  if (at >= 0) {
    const end = Math.max(at + 2, module.source.match[at + 2] as number);
    for (const { k, v } of toks.slice(at + 2, end + 1)) if (k === 's') matcher.push(v);
  }
  return { file: path, matcher };
}
