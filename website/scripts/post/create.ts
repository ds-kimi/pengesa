import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostRead } from '../../lib/blog/post/read.ts';
import { examplePost, kits, postsFolder } from '../../lib/blog/post/types.ts';
import { comingDays } from './days.ts';
import type { Claim } from './github.ts';

function slugOf(title: string): string {
  const plain = title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return plain
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** A look that the posts just before and after that day do not have. */
export function freeKit(posts: PostRead[], day: string): string {
  const dated = posts.flatMap(({ post }) => (post?.date ? [{ ...post, date: post.date }] : []));
  const sorted = dated.toSorted((a, b) => a.date.localeCompare(b.date));
  const before = sorted.filter(({ date }) => date < day).slice(-2);
  const near = [...before, ...sorted.filter(({ date }) => date > day).slice(0, 2)];
  const used = (kit: string) => dated.filter((post) => post.kit === kit).length;
  const free = kits.filter((kit) => !near.some((post) => post.kit === kit));
  return free.toSorted((a, b) => used(a) - used(b))[0] ?? kits[0];
}

/** Copies the example under the name of the title, with the first free day. */
export function createPost(title: string, posts: PostRead[], claims: Claim[], root: string) {
  const slug = slugOf(title);
  if (!slug) throw new Error('Give the title: pnpm post new "How I found it"');
  const folder = join(root, postsFolder, slug);
  if (existsSync(folder)) throw new Error(`${postsFolder}/${slug} is there already`);
  // From tomorrow: a post that is written now is not live this morning.
  const days = comingDays(posts, claims, new Date(Date.now() + 86_400_000), 400);
  const day = days.find(({ taken }) => !taken)?.day ?? '';
  cpSync(join(root, postsFolder, examplePost), folder, { recursive: true });
  const file = join(folder, 'index.mdx');
  const text = readFileSync(file, 'utf8')
    .replace(/^title: .*$/m, () => `title: ${title}`)
    .replace(/^description: .*$/m, (line) => line.replace(': ', ': TODO. ').slice(0, 170))
    .replace(/^cover: /m, `date: ${day}\ncover: TODO. `)
    .replace(/^kit: .*$/m, `kit: ${freeKit(posts, day)}`);
  writeFileSync(file, text);
  return { slug, day };
}
