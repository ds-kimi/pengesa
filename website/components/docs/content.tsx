import { evaluate } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import type { DocPage } from '../../lib/docs/pages.ts';
import { type Prepared, prepare } from '../../lib/docs/prepare.ts';
import { readSource } from '../../lib/docs/source.ts';
import type { Node } from '../../lib/markdown/tree.ts';
import { HeadCell } from '../ui/table/table.tsx';
import { DocTable, H2, H3, Pre } from './parts.tsx';
import { Picture } from './picture.tsx';

const components = { pre: Pre, table: DocTable, th: HeadCell, h2: H2, h3: H3, img: Picture };

/** Reads the document of a page, and gives its title, its headings and its body. */
export async function renderDoc(page: DocPage) {
  let prepared: Prepared | undefined;
  const { default: Body } = await evaluate(readSource(page), {
    ...runtime,
    format: 'md',
    remarkPlugins: [
      remarkGfm,
      () => (tree: unknown) => {
        prepared = prepare(tree as Node, page);
      },
    ],
  });
  if (!prepared) throw new Error(`${page.file} was not prepared`);
  return { ...prepared, body: <Body components={components} /> };
}
