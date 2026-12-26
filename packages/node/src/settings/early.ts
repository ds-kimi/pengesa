import fs from 'node:fs';
import Module from 'node:module';
import { basename, relative, resolve, sep } from 'node:path';
import { ONE_PATH, PROMISE_ONLY, TWO_PATHS } from '../sinks/fs/methods.ts';

// Taken before `fs` is hooked: a read of pengesa's own must not make that hook active.
const { readFileSync, statSync } = fs;

const PATHS = [...ONE_PATH, ...TWO_PATHS, 'glob'].flatMap((name) => [name, `${name}Sync`]);

/**
 * What an application may take out of a module of Node and keep. `exec` and
 * `createReadStream` are not here: they call an exported function, the hooked one.
 */
const HOOKED: ReadonlySet<string> = new Set([
  ...PATHS,
  ...PROMISE_ONLY,
  ...['execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync'],
  ...['Script', 'createScript', 'compileFunction'],
  ...['runInContext', 'runInNewContext', 'runInThisContext'],
]);

const FROM = String.raw`require\(\s*['"](?:node:)?(?:fs|fs\/promises|child_process|vm)['"]\s*\)(?:\.promises)?`;
const ASKS = new RegExp(FROM);
/** `const fs = require('fs')`: the name under which a file keeps the module. */
const KEPT = new RegExp(String.raw`\b(\w{1,64})\s{0,8}=\s*${FROM}\s*(?:[;,\n]|$)`, 'g');

/** The ways to keep a function of what `from` matches. A call made at once keeps none. */
const waysOut = (from: string): RegExp[] => [
  // `const { readFile, promises: { open } } = fs`
  new RegExp(String.raw`\{([^;=]{1,1000})\}\s*=\s*(?:${from})(?:\.promises)?\s*(?:[;,\n]|$)`, 'g'),
  // `const read = fs.readFileSync;`
  new RegExp(String.raw`=\s*(?:${from})(?:\.promises)?\.(\w+)\s*(?:[;,\n]|$)`, 'g'),
  // `const read = promisify(fs.readFile)`, also as TypeScript writes it
  new RegExp(String.raw`\bpromisify\)?\(\s*(?:${from})(?:\.promises)?\.(\w+)\s*\)`, 'g'),
];

/** Files of an application are small; a bundle reads each function where it calls it. */
const MAX_FILE_BYTES = 200_000;
const MAX_FILES = 200;
const SHOWN = 3;

interface Loaded {
  filename: string | null;
  loaded: boolean;
  children?: Loaded[];
}

/** The part of a file that has run: all of it, or up to the line that led to `install()`. */
function ranSoFar({ loaded, children }: Loaded, text: string): string {
  if (loaded) return text;
  const next = children?.at(-1)?.filename;
  const name = next ? basename(next).replace(/\.\w+$/, '') : '';
  const call = text.search(/\b(?:pengesa|install|register)\s*\(/);
  const at = call >= 0 ? call : text.lastIndexOf(name);
  return at > 0 ? text.slice(0, at) : '';
}

/**
 * The hooked functions that `text` takes out of their module by name. Only
 * `commands.allow` looks at `fork`: without a list it is as good as not hooked.
 */
export function takenEarly(text: string, withFork = false): string[] {
  // Most files ask for none of the three, and the patterns below cost milliseconds on a large one.
  if (!ASKS.test(text)) return [];
  const kept = [...text.matchAll(KEPT)].map(([, name]) => String.raw`\b${name}\b`);
  const names = waysOut([FROM, ...kept].join('|')).flatMap((pattern) =>
    [...text.matchAll(pattern)].flatMap(([, found = '']) => found.match(/\w+/g) ?? []),
  );
  return [...new Set(names)].filter((name) => HOOKED.has(name) || (withFork && name === 'fork'));
}

/** The functions a loaded file kept. One that is gone or was never on the disk says nothing, and the others do. */
function namesIn(file: Loaded, withFork: boolean): string[] {
  const path = file.filename as string;
  try {
    if (!/\.c?js$/.test(path) || statSync(path).size > MAX_FILE_BYTES) return [];
    return takenEarly(ranSoFar(file, readFileSync(path, 'utf8')), withFork);
  } catch {
    return [];
  }
}

/**
 * A warning when a CommonJS file of the application kept a function of `fs`,
 * `child_process` or `vm` before pengesa replaced it: what the file calls is
 * the original, no check sees it, and nothing else would say so. Files loaded
 * with `import` are not in this list, and need no warning for a named import.
 */
export function earlyWarnings(root: string, withFork: boolean): string[] {
  const cache = (Module as unknown as { _cache?: Record<string, Loaded> })._cache ?? {};
  // `root` may be given as `.`, with a slash at its end, or with `/` on Windows.
  const folder = resolve(root, '_').slice(0, -1);
  const own = Object.values(cache).filter(
    ({ filename }) => filename?.startsWith(folder) && !filename.includes('node_modules'),
  );
  const found = own.slice(0, MAX_FILES).flatMap((file) => {
    const names = namesIn(file, withFork);
    const path = relative(folder, file.filename as string);
    return names.length ? [`${path.split(sep).join('/')} (${names.join(', ')})`] : [];
  });
  if (!found.length) return [];
  const more = found.length > SHOWN ? ` and ${found.length - SHOWN} more` : '';
  return [
    `these files took functions of Node before pengesa started, and what they do with them is not checked: ${found.slice(0, SHOWN).join(', ')}${more}. Call pengesa above their require(), or load it first with node --import ./pengesa.mjs, which npx pengesa init writes`,
  ];
}
