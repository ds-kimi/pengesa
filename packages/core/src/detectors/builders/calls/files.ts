import { defineDetector } from '../../define.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, refuse, textsOf } from '../options.ts';

export interface OnlyFilesOptions extends BuilderOptions {
  /** Absolute paths of the files and folders the routes read. */
  read?: readonly string[];
  /** The same for what they write or remove; they may read it too. */
  write?: readonly string[];
}

const ABSOLUTE = /^(?:[\\/]|[a-z]:[\\/])/i;
const MODULE = /[\\/]node_modules[\\/]/;

const DRIVE = /^[a-z]:[\\/]/i;
/** Windows does not tell `C:` from `c:`, nor any other letter, nor `/` from `\`. */
const asWindows = (path: string) => path.toLowerCase().replaceAll('\\', '/');

/** Tests whether a path is `folder` or inside it. */
function inside(folder: string): (path: string) => boolean {
  // `/data//files/./` is `/data/files`, which is how a path arrives.
  const plain = folder.replace(/(?<=[^\\/])([\\/])(?:\.?[\\/])+/g, '$1');
  const root = plain.replace(/[\\/]\.?$/, '');
  const onWindows = asWindows(root);
  return (path) => {
    const isWindows = DRIVE.test(path);
    const own = isWindows ? onWindows : root;
    const full = isWindows ? asWindows(path) : path;
    // `/data` is a folder of whatever drive the app runs on, which cannot be known here.
    const at = isWindows && own[1] !== ':' ? full.slice(2) : full;
    const next = at[own.length];
    return at.startsWith(own) && (next === undefined || next === '/' || next === '\\');
  };
}

function foldersOf(id: string, name: string, value: unknown) {
  const folders = textsOf(id, name, value);
  const wrong = folders.find((f) => !ABSOLUTE.test(f) || f.split(/[\\/]/).includes('..'));
  if (wrong !== undefined) refuse(id, `${name}: "${wrong}" must be an absolute path without ".."`);
  return folders.map(inside);
}

/**
 * The routes use only these files and folders. Paths are compared with
 * `..` resolved and links not followed. Reading below `node_modules`
 * passes: a package may load a part of itself on first use.
 */
export function onlyFiles(options: OnlyFilesOptions): Detector<'file'> {
  const { id } = options;
  if (!options.read && !options.write) refuse(id, 'read or write must list the files');
  const write = foldersOf(id, 'write', options.write ?? []);
  const read = [...write, ...foldersOf(id, 'read', options.read ?? [])];
  return defineDetector({
    ...declared(options, 'The client chooses which file the server opens'),
    on: 'file',
    check({ call: { path, op } }) {
      if ((op === 'write' ? write : read).some((holds) => holds(path))) return undefined;
      if (op === 'read' && MODULE.test(path)) return undefined;
      return { reason: `a file this route does not ${op}`, value: path };
    },
  });
}
