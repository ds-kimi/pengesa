import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'oxc-parser';

export interface FoundRegex {
  /** `file:line` of a literal, or `new RegExp` for one built at run time. */
  where: string;
  regex: RegExp;
}

const SOURCE = /^(?:packages\/[^/]+\/src|scripts)\/.*\.(?:[cm]?ts|mjs)$/;

function sourceFiles(root: string): string[] {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return listed.split('\n').filter((file) => SOURCE.test(file));
}

type Node = { type?: string; start?: number; regex?: { pattern: string; flags: string } };

function walk(node: unknown, visit: (node: Node) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  visit(node as Node);
  for (const child of Object.values(node)) walk(child, visit);
}

/** Every regular expression literal in the shipped sources and the scripts. */
export function literalRegexes(root: string): FoundRegex[] {
  const found: FoundRegex[] = [];
  for (const file of sourceFiles(root)) {
    const text = readFileSync(join(root, file), 'utf8');
    walk(parseSync(file, text).program, (node) => {
      if (node.type !== 'Literal' || !node.regex) return;
      const line = text.slice(0, node.start).split('\n').length;
      found.push({
        where: `${file}:${line}`,
        regex: new RegExp(node.regex.pattern, node.regex.flags),
      });
    });
  }
  return found;
}

/**
 * Runs `load` with the `RegExp` constructor watched and returns every
 * expression built meanwhile: the ones assembled from strings, which no
 * parser can read out of the source.
 */
export async function constructedRegexes(load: () => Promise<unknown>): Promise<FoundRegex[]> {
  const found: FoundRegex[] = [];
  const Original = globalThis.RegExp;
  globalThis.RegExp = new Proxy(Original, {
    construct(target, args: [string | RegExp, string?]) {
      const regex = new target(...args);
      found.push({ where: 'new RegExp', regex });
      return regex;
    },
  });
  try {
    await load();
  } finally {
    globalThis.RegExp = Original;
  }
  return found;
}
