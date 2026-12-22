import type { App, Module } from '../../modules/load.ts';

/**
 * The path of `module` from the root of the Next.js app it belongs to: the
 * nearest folder with a `next.config`, or whose `package.json` names Next.
 * A workspace that declares everything at the root has only the first.
 */
export function insideNext(
  { packages, nextRoots }: App,
  { source: { path } }: Module,
): string | undefined {
  const declared = packages.flatMap(({ dir, uses }) => (uses.next ? [dir] : []));
  const [root] = [...declared, ...nextRoots]
    .filter((dir) => !dir || path.startsWith(`${dir}/`))
    .sort((a, b) => b.length - a.length);
  if (root === undefined) return undefined;
  return root ? path.slice(root.length + 1) : path;
}
