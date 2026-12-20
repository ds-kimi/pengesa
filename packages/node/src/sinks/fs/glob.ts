/**
 * The path-like arguments of `glob`: the pattern, or each pattern of a
 * list, then the `cwd` option. A climbing pattern or a `cwd` taken from
 * the request both move the search outside the directory the app meant.
 */
export function globPaths(args: unknown[]): unknown[] {
  const [pattern, options] = args;
  const patterns = Array.isArray(pattern) ? pattern : [pattern];
  const cwd =
    options && typeof options === 'object' ? (options as { cwd?: unknown }).cwd : undefined;
  return cwd === undefined ? patterns : [...patterns, cwd];
}
