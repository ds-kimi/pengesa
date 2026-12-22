/** Every file named in one entry of `exports`: a text, a list, or texts by condition. */
function filesIn(entry: unknown, depth = 0): string[] {
  if (typeof entry === 'string') return [entry];
  if (typeof entry !== 'object' || entry === null || depth > 5) return [];
  return Object.values(entry).flatMap((value) => filesIn(value, depth + 1));
}

/** A file that a build writes, and the source it is most likely made from. */
function withSource(file: string): string[] {
  const source = file.replace(/^\.\/(?:dist|build|lib|out)\/(?:(?:esm|cjs|types)\/)?/, './src/');
  const bare = source.replace(/\.d\.([cm]?)ts$/, '.$1js');
  return [...new Set([file, bare])];
}

/**
 * The files that `exports` or `imports` of a `package.json` gives for
 * `name` (`.`, `./users`, `#db`), `*` included. All conditions are tried:
 * which of them holds is for the app to say, the code is the same.
 */
export function filesFor(map: unknown, name: string): string[] {
  const isMap =
    typeof map === 'object' && map !== null && Object.keys(map).some((key) => /^[.#]/.test(key));
  if (!isMap) return name === '.' ? filesIn(map).flatMap(withSource) : [];
  for (const [key, entry] of Object.entries(map as object)) {
    const [before = '', after] = key.split('*');
    if (after === undefined ? key !== name : !name.startsWith(before) || !name.endsWith(after))
      continue;
    const star = after === undefined ? '' : name.slice(before.length, name.length - after.length);
    const files = filesIn(entry).map((file) => file.replaceAll('*', () => star));
    if (files.length) return files.flatMap(withSource);
  }
  return [];
}
