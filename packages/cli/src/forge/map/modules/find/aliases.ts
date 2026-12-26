import { posix } from 'node:path';
import { readSource } from '../../read/lex/tokens.ts';
import { readText } from './walk/walk.ts';

/** One entry of `paths` in a tsconfig: files under `dir` may import `prefix…`. */
export interface Alias {
  dir: string;
  prefix: string;
  exact: boolean;
  /** From `dir`. */
  targets: string[];
}

interface Options {
  baseUrl?: string;
  paths?: Record<string, string[]>;
}

interface Config {
  extends?: unknown;
  compilerOptions?: Options;
}

/** A tsconfig holds comments and trailing commas, which `JSON.parse` refuses. */
function parseConfig(root: string, path: string): Config | undefined {
  try {
    const { toks } = readSource(path, readText(root, path));
    const clean = toks.filter(({ v, k }, i) => {
      const next = toks[i + 1]?.v;
      return k !== 'p' || v !== ',' || (next !== '}' && next !== ']');
    });
    return JSON.parse(clean.map(({ k, v }) => (k === 's' ? `"${v}"` : v)).join(' ')) as Config;
  } catch {
    return undefined;
  }
}

/** What can be used of the options: a file somebody wrote by hand may hold anything. */
function cleaned({ baseUrl, paths }: { baseUrl?: unknown; paths?: unknown }): Options {
  const isMap = typeof paths === 'object' && paths !== null;
  const lists = Object.entries(isMap ? paths : {}).map(([pattern, targets]) => {
    const list = Array.isArray(targets) ? targets : [];
    return [pattern, list.filter((target) => typeof target === 'string')] as const;
  });
  return {
    ...(typeof baseUrl === 'string' && { baseUrl }),
    ...(isMap && { paths: Object.fromEntries(lists) }),
  };
}

/** The options of `path`, or of the file next to it that it extends. `asked` holds those read on the way: each can name all of them. */
function optionsOf(
  root: string,
  path: string,
  asked = new Set<string>(),
  depth = 0,
): Options & { at: string } {
  const at = posix.dirname(path);
  asked.add(path);
  const config = parseConfig(root, path);
  const own = cleaned(config?.compilerOptions ?? {});
  if (own.paths || depth > 3) return { ...own, at };
  // Of a list, the last one wins.
  for (const parent of [config?.extends].flat().reverse()) {
    if (typeof parent !== 'string' || !parent.startsWith('.')) continue;
    const bare = posix.normalize(posix.join(at, parent));
    const file = bare.endsWith('.json') ? bare : `${bare}.json`;
    if (asked.has(file)) continue;
    const given = optionsOf(root, file, asked, depth + 1);
    if (given.paths || given.baseUrl) return given;
  }
  return { ...own, at };
}

/** The import aliases of every package folder, the deepest first: its config wins. */
export function aliasesOf(root: string, dirs: readonly string[]): Alias[] {
  const found: Alias[] = [];
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) {
    const options = ['tsconfig.json', 'jsconfig.json']
      .map((name) => optionsOf(root, posix.join(dir, name)))
      .find(({ paths, baseUrl }) => paths ?? baseUrl);
    if (!options) continue;
    const base = posix.relative(dir || '.', posix.join(options.at, options.baseUrl ?? '.'));
    for (const [pattern, targets] of Object.entries(options.paths ?? {})) {
      const exact = !pattern.endsWith('*');
      const strip = (text: string) => (exact ? text : text.replace(/\*$/, ''));
      // `"@/*": ["*"]` leaves nothing of the target: the folder itself, with its slash.
      const to = targets.map((target) => posix.join(base, strip(target) || './'));
      found.push({ dir, prefix: strip(pattern), exact, targets: to });
    }
    if (options.baseUrl) found.push({ dir, prefix: '', exact: false, targets: [`${base}/`] });
  }
  return found;
}
