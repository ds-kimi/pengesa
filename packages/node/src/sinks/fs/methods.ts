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
  'readlink',
] as const;

export const TWO_PATHS = ['rename', 'copyFile', 'cp', 'symlink', 'link'] as const;

/** Only exists in this form: it returns a promise from `fs` itself. */
export const PROMISE_ONLY = ['openAsBlob'] as const;

/** Return a stream at once, so a block can only be thrown. */
export const STREAMS = ['createReadStream', 'createWriteStream'] as const;
