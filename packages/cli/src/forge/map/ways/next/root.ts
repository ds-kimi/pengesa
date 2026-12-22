import type { App, Module } from '../../modules/load.ts';

/**
 * The path of `module` from the root of the Next.js app it belongs to: the
 * nearest folder with a `next.config`, or whose `package.json` names Next.
 * With `pageExtensions`, `users.page.tsx` is given as `users.tsx`.
 * A workspace that declares everything at the root has only the first.
 */
export function insideNext(
  { packages, nextRoots, longEndings }: App,
  { source: { path } }: Module,
): string | undefined {
  const declared = packages.flatMap(({ dir, uses }) => (uses.next ? [dir] : []));
  const [root] = [...declared, ...nextRoots]
    .filter((dir) => !dir || path.startsWith(`${dir}/`))
    .sort((a, b) => b.length - a.length);
  if (root === undefined) return undefined;
  const own = root ? path.slice(root.length + 1) : path;
  return longEndings.includes(root) ? own.replace(/([^/.])\.[^/.]+(?=\.[^/.]+$)/, '$1') : own;
}
