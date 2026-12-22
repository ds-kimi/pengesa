import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

export const root = join(import.meta.dirname, '../..');

export const read = (path: string): string => readFileSync(join(root, path), 'utf8');

/** The Markdown pages of the repository that people are sent to, by path from the root. */
export function pages(): string[] {
  const below = (dir: string): string[] =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
      const path = `${dir}/${entry.name}`;
      // Working notes, not part of the repository.
      if (path === 'docs/handoff') return [];
      if (entry.isDirectory()) return below(path);
      return entry.name.endsWith('.md') ? [path] : [];
    });
  const own = ['README.md', 'ARCHITECTURE.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md'];
  return [...own, 'llms.txt', 'corpus/README.md', ...below('docs'), ...below('templates')];
}

export interface Block {
  lang: string;
  /** What follows the language: `fragment` for code that does not stand alone. */
  note: string;
  code: string;
  line: number;
}

/** The fenced blocks of a page. */
export function blocks(text: string): Block[] {
  const fence = /^```(\w*)[^\S\n]*(.*)\n([\s\S]*?)^```$/gm;
  return [...text.matchAll(fence)].map((m) => ({
    lang: m[1] as string,
    note: m[2] as string,
    code: m[3] as string,
    line: text.slice(0, m.index).split('\n').length,
  }));
}

/** The files a page gives in full: the blocks whose first line is a comment with a path. */
export function namedFiles(text: string): Record<string, string> {
  const files = blocks(text).flatMap(({ code }) => {
    const name = /^\/\/ ([\w./-]+\.[jt]s)\n/.exec(code)?.[1];
    return name ? [[name, code] as const] : [];
  });
  return Object.fromEntries(files);
}

const withoutCode = (text: string) => text.replace(/^```[\s\S]*?^```$/gm, '');

/** The anchors GitHub gives to the headings of a page. */
export function anchors(text: string): Set<string> {
  const seen = new Map<string, number>();
  const found = [...withoutCode(text).matchAll(/^#{1,6} (.+)$/gm)].map(([, title = '']) => {
    const slug = title
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s/g, '-');
    const times = seen.get(slug) ?? 0;
    seen.set(slug, times + 1);
    return times ? `${slug}-${times}` : slug;
  });
  return new Set(found);
}

export interface Link {
  /** From the root of the repository, `/` between folders. */
  path: string;
  anchor: string | undefined;
}

/** The links of a page that stay in the repository. */
export function ownLinks(page: string, text: string): Link[] {
  const targets = [...withoutCode(text).matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1] as string);
  return targets
    .filter((target) => !/^[a-z]+:/i.test(target))
    .map((target) => {
      const [path = '', anchor] = target.split('#');
      const full = path ? join(root, dirname(page), decodeURI(path)) : join(root, page);
      return { path: relative(root, full).split(sep).join('/'), anchor };
    });
}
