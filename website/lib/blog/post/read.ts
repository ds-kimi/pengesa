import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fieldProblems } from '../fields/problems.ts';
import { readMatter } from './matter.ts';
import { examplePost, type Post, type PostFields, postsFolder } from './types.ts';

export interface PostRead {
  slug: string;
  post?: Post;
  problems: string[];
}

/** Reads a post, and says everything that is wrong with its first lines. */
export function readPost(source: string, slug: string): PostRead {
  const { fields, body, problems } = readMatter(source);
  const all = [...problems, ...fieldProblems(fields)];
  if (all.length) return { slug, problems: all };
  // `fieldProblems` has just checked each of them.
  const checked = fields as unknown as PostFields;
  return { slug, problems: [], post: { ...checked, draft: checked.draft === true, slug, body } };
}

export function readPosts(root: string = process.cwd()): PostRead[] {
  const folder = join(root, postsFolder);
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => {
      const file = join(folder, name, 'index.mdx');
      return existsSync(file)
        ? readPost(readFileSync(file, 'utf8'), name)
        : { slug: name, problems: ['has no index.mdx'] };
    });
}

/** The days that are taken, and by which post. The example takes none. */
export function daysTaken(posts: PostRead[]): Map<string, string[]> {
  const days = new Map<string, string[]>();
  for (const { slug, post } of posts) {
    if (!post?.date || slug === examplePost) continue;
    days.set(post.date, [...(days.get(post.date) ?? []), slug]);
  }
  return days;
}
