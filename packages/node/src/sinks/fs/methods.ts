// The `fs` functions that are hooked, by how many of their leading
// arguments are paths. Reading, writing, listing and removing are covered;
// `stat`, `access`, `exists` and `realpath` are not: they are the calls a
// framework makes most, and what they give away is whether a file exists.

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
] as const;

export const TWO_PATHS = ['rename', 'copyFile', 'cp', 'symlink', 'link'] as const;

/** Return a stream at once, so a block can only be thrown. */
export const STREAMS = ['createReadStream', 'createWriteStream'] as const;
