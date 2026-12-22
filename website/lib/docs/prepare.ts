import { nameCodeBlocks } from '../markdown/code.ts';
import { type Heading, nameHeadings } from '../markdown/headings.ts';
import { type Node, setAttributes, textOf, walk } from '../markdown/tree.ts';
import { resolveImage } from './links/media.ts';
import { resolveLink } from './links/resolve.ts';
import type { DocPage } from './pages.ts';

export interface Prepared {
  title: string;
  headings: Heading[];
}

/** Points links and images at the site. Throws on one that is broken: the build stops. */
export function pointLinks(tree: Node, page: DocPage): void {
  for (const node of walk(tree)) {
    if (node.type === 'link' || node.type === 'definition') {
      node.url = resolveLink(node.url ?? '', page);
    } else if (node.type === 'image') {
      node.url = resolveImage(node.url ?? '', node.alt ?? '', page.file);
    } else if (node.type === 'html') {
      throw new Error(`${page.file} has HTML, which the site does not show: ${node.value}`);
    }
  }
}

/** A table that scrolls is announced by the heading above it. */
export function nameTables(tree: Node): void {
  let above = '';
  for (const node of tree.children ?? []) {
    if (node.type === 'heading') above = textOf(node);
    if (node.type === 'table') setAttributes(node, { 'aria-label': above });
  }
}

/** A video has a text to open below it, and neither may be inside a paragraph. */
export function liftImages(tree: Node): void {
  tree.children = (tree.children ?? []).map((node) => {
    const [only, ...others] = node.type === 'paragraph' ? (node.children ?? []) : [];
    return only?.type === 'image' && others.length === 0 ? only : node;
  });
}

/** Changes the tree of a document into the tree of its page, without the title. */
export function prepare(tree: Node, page: DocPage): Prepared {
  const [title, ...headings] = nameHeadings(tree);
  if (title?.depth !== 1) throw new Error(`${page.file} does not start with its title`);
  pointLinks(tree, page);
  nameCodeBlocks(tree);
  nameTables(tree);
  liftImages(tree);
  tree.children = (tree.children ?? []).filter(
    (node) => node.type !== 'heading' || node.depth !== 1,
  );
  return { title: title.text, headings };
}
