import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pageAt } from '../../docs/pages.ts';
import { readSource } from '../../docs/source.ts';
import { nameHeadings } from '../../markdown/headings.ts';
import { parseMarkdown } from '../../markdown/parse.ts';
import type { Node } from '../../markdown/tree.ts';
import { imageSize } from '../media/size.ts';
import { goesLive } from '../post/dates.ts';
import type { Post } from '../post/types.ts';

const OTHER_PAGES = ['/', '/playground', '/features', '/blog', '/changelog', '/contributors'];
const LARGEST = 300_000;

function anchorProblem(path: string, anchor: string): string | undefined {
  const page = pageAt(path);
  if (!page) return undefined;
  const known = nameHeadings(parseMarkdown(readSource(page))).some(({ id }) => id === anchor);
  return known ? undefined : `${path} has no heading #${anchor}`;
}

function postProblem(slug: string, from: Post, posts: Post[]): string | undefined {
  const target = posts.find((post) => post.slug === slug);
  if (!target) return `there is no post ${slug}`;
  if (from.draft || !from.date) return undefined;
  const live = !target.draft && target.date && goesLive(target.date) <= goesLive(from.date);
  return live ? undefined : `the post ${slug} is not live yet when this one is`;
}

/** What is wrong with a link of a post. An address of another site is not opened. */
export function linkProblem(url: string, from: Post, posts: Post[]): string | undefined {
  if (/^(?:https:\/\/|mailto:|#)/.test(url)) return undefined;
  if (!/^\/(?!\/)/.test(url)) return `${url} has to start with https://, / or #`;
  const [path = '', anchor] = url.split('#');
  const slug = path.match(/^\/blog\/([^/]+)$/)?.[1];
  if (slug) return postProblem(slug, from, posts);
  if (!OTHER_PAGES.includes(path) && !pageAt(path)) return `${path} is not a page of the site`;
  return anchor ? anchorProblem(path, anchor) : undefined;
}

/** What is wrong with an image, which is a file of the folder of its post. */
export function imageProblem({ url = '', alt }: Node, folder: string): string | undefined {
  if (!/^\.\/[\w-]+\.(?:png|webp)$/.test(url)) return `${url} has to be ./name.png or ./name.webp`;
  const file = join(folder, url);
  if (!existsSync(file)) return `${url} is not in the folder`;
  if (!alt) return `${url} has no text for who cannot see it: ![what it shows](${url})`;
  if (statSync(file).size > LARGEST) return `${url} is over ${LARGEST / 1000} kB`;
  return imageSize(file) ? undefined : `${url} is not a real PNG or WebP image`;
}
