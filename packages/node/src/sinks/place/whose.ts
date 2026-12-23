const NOT_OURS =
  /[\\/]node_modules[\\/]|^turbopack:|[\\/]\.next-internal[\\/]|[\\/]webpack[\\/](?:bootstrap|runtime)/;

/** Code of a dependency, or what a bundler adds. */
export function isLibrary(file: string): boolean {
  return NOT_OURS.test(file);
}

/** Where pengesa is when it is a file of its own: installed, linked, or run from its repository. */
export function isPengesa(file: string): boolean {
  return (
    isLibrary(file) ||
    /[\\/]pengesa[\\/]dist[\\/]|[\\/]packages[\\/][^\\/]+[\\/]src[\\/]/.test(file)
  );
}

/**
 * True for a file of pengesa, whose own frames come first. `own` is one of
 * them: the others are beside it when it is built, and in the `src` of a
 * package beside its own when it runs from its repository.
 */
export function isOwn(file: string, own: string): boolean {
  const path = file.replaceAll('\\', '/');
  const base = own.replaceAll('\\', '/').replace(/\/[^/]+\/src\/.*$|\/[^/]*$/, '');
  return path.startsWith(`${base}/`) && /^\/(?:[^/]+\/src\/|[^/]+$)/.test(path.slice(base.length));
}
