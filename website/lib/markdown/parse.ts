import { createProcessor } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import type { Node } from './tree.ts';

const processor = createProcessor({ format: 'md', remarkPlugins: [remarkGfm] });

export function parseMarkdown(source: string): Node {
  return processor.parse(source) as Node;
}
