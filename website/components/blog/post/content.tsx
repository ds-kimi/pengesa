import { evaluate } from '@mdx-js/mdx';
import type { ComponentProps } from 'react';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import { pointImages } from '../../../lib/blog/media/files.ts';
import type { Post } from '../../../lib/blog/post/types.ts';
import { figureKey } from '../../../lib/blog/syntax/figures.ts';
import { importsOf } from '../../../lib/blog/syntax/imports.ts';
import { nameTables } from '../../../lib/docs/prepare.ts';
import { nameCodeBlocks } from '../../../lib/markdown/code.ts';
import { type Heading, nameHeadings } from '../../../lib/markdown/headings.ts';
import type { Node } from '../../../lib/markdown/tree.ts';
import { DocTable, H2, H3, Pre } from '../../docs/parts.tsx';
import { HeadCell } from '../../ui/table/table.tsx';
import { blocksOf } from '../blocks/all.tsx';
import styles from '../blog.module.css';
import { Scene } from './scene.tsx';

function Picture({ alt, ...image }: ComponentProps<'img'>) {
  return <img className={styles.picture} alt={alt} loading="lazy" decoding="async" {...image} />;
}

/** The figures that were made for this post. */
function ownComponents(slug: string, imported: Map<string, string>) {
  const own = [...imported].map(([name, file]) => {
    const from = figureKey(slug, file, name);
    return [name, (given: { description: string }) => <Scene from={from} given={given} />] as const;
  });
  return Object.fromEntries(own);
}

/** Reads a post, and gives its headings and its body. `pnpm post check` has read it before. */
export async function renderPost({ slug, body }: Post) {
  let headings: Heading[] = [];
  let imported = new Map<string, string>();
  const plugin = () => (root: unknown) => {
    const tree = root as Node;
    imported = importsOf(tree);
    tree.children = (tree.children ?? []).filter(({ type }) => type !== 'mdxjsEsm');
    headings = nameHeadings(tree);
    pointImages(tree, slug);
    nameCodeBlocks(tree);
    nameTables(tree);
  };
  const { default: Body } = await evaluate(body, {
    ...runtime,
    format: 'mdx',
    remarkPlugins: [remarkGfm, plugin],
  });
  const own = ownComponents(slug, imported);
  const markdown = { pre: Pre, table: DocTable, th: HeadCell, h2: H2, h3: H3, img: Picture };
  return { headings, body: <Body components={{ ...markdown, ...blocksOf(slug), ...own }} /> };
}
