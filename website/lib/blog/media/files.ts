import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Node, setAttributes, walk } from '../../markdown/tree.ts';
import { type Post, postsFolder } from '../post/types.ts';
import { imageSize } from './size.ts';

export interface PostImage {
  /** Below `/media/`. */
  path: string[];
  file: string;
}

/** The images of these posts only: one of a post to come is not served either. */
export function imagesOf(posts: Post[]): PostImage[] {
  return posts.flatMap(({ slug }) => {
    const folder = join(process.cwd(), postsFolder, slug);
    const names = readdirSync(folder).filter((name) => /\.(?:png|webp)$/.test(name));
    return names.map((name) => ({ path: ['blog', slug, name], file: join(folder, name) }));
  });
}

/** Points the images of a post at the site, with their size. */
export function pointImages(tree: Node, slug: string): void {
  for (const node of walk(tree)) {
    if (node.type !== 'image') continue;
    const name = (node.url ?? '').slice(2);
    const size = imageSize(join(process.cwd(), postsFolder, slug, name));
    if (!size) throw new Error(`${slug}: ${name} is not an image`);
    node.url = `/media/blog/${slug}/${name}`;
    setAttributes(node, { width: `${size.width}`, height: `${size.height}` });
  }
}
