// The `fs` functions that are hooked, by how many of their leading
// arguments are paths. Reading, writing, listing, removing and changing
// who may read are covered; `stat`, `access`, `exists` and `realpath` are
// not: they are the calls a framework makes most, and what they give away
// is whether a file exists.

export const ONE_PATH = [
  'readFile',
  'writeFile',
  'appendFile',
  'open',
  'readdir',
  'opendir',
  'unlink',
  'rm',
  'rmdir',
  'mkdir',
  'truncate',
  'chmod',
  'lchmod',
  'chown',
  'lchown',
  'utimes',
  'lutimes',
  'mkdtemp',
  'mkdtempDisposable',
  'readlink',
] as const;

export const TWO_PATHS = ['rename', 'copyFile', 'cp', 'symlink', 'link'] as const;

/** Only exists in this form: it returns a promise from `fs` itself. */
export const PROMISE_ONLY = ['openAsBlob'] as const;

/** Return a stream at once, so a block can only be thrown. */
export const STREAMS = ['createReadStream', 'createWriteStream'] as const;

const READS: ReadonlySet<string> = new Set(
  'readFile readdir opendir readlink openAsBlob createReadStream glob'.split(' '),
);

/** Whether `name` reads the path at `index` of its arguments, or changes the disk there. */
export function opOf(name: string, args: readonly unknown[], index: number): 'read' | 'write' {
  if (READS.has(name)) return 'read';
  if (name === 'copyFile' || name === 'cp') return index === 0 ? 'read' : 'write';
  if (name !== 'open') return 'write';
  const flags = args[1];
  // The two low bits of the flags are the access mode, 0 for read only.
  if (typeof flags === 'number') return (flags & 3) === 0 ? 'read' : 'write';
  return typeof flags !== 'string' || flags === 'r' || /^(?:rs|sr)$/.test(flags) ? 'read' : 'write';
}
