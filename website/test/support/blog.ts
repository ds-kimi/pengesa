import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const FIELDS = {
  title: 'A title long enough',
  description: 'What the reader knows after reading this post, said in one sentence.',
  date: '2027-01-12',
  author: 'ds-kimi',
  tags: '[node]',
  kit: 'weave',
  cover: 'A picture of a loom',
};

/** The source of a post. A field set to nothing is left out. */
export function postText(
  fields: Record<string, string | undefined> = {},
  body = 'Text.\n',
): string {
  const all = Object.entries({ ...FIELDS, ...fields }).filter(([, value]) => value !== undefined);
  return `---\n${all.map(([name, value]) => `${name}: ${value}`).join('\n')}\n---\n\n${body}`;
}

/** A copy of the site with only these files in its blog, and the real authors. */
export function blogWith(files: Record<string, string | Uint8Array>): string {
  const root = mkdtempSync(join(tmpdir(), 'blog-'));
  mkdirSync(join(root, 'content/blog'), { recursive: true });
  cpSync('content/authors', join(root, 'content/authors'), { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, 'content', path.startsWith('authors/') ? path : `blog/${path}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}
