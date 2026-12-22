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

interface Config {
  extends?: unknown;
  compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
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

/** The options of `path`, or of the file next to it that it extends. */
function optionsOf(
  root: string,
  path: string,
  depth = 0,
): Config['compilerOptions'] & { at: string } {
  const at = posix.dirname(path);
  const config = parseConfig(root, path);
  const own = config?.compilerOptions ?? {};
  if (own.paths || depth > 3) return { ...own, at };
  const parent = config?.extends;
  if (typeof parent !== 'string' || !parent.startsWith('.')) return { ...own, at };
  const file = posix.normalize(posix.join(at, parent));
  return { ...optionsOf(root, file.endsWith('.json') ? file : `${file}.json`, depth + 1) };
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
      const to = targets.map((target) => posix.join(base, strip(target)));
      found.push({ dir, prefix: strip(pattern), exact, targets: to });
    }
    if (options.baseUrl) found.push({ dir, prefix: '', exact: false, targets: [`${base}/`] });
  }
  return found;
}
