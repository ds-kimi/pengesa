import { type Node, setAttributes, textOf, walk } from './tree.ts';

export interface Heading {
  depth: number;
  text: string;
  id: string;
}

/** The rule of GitHub, where the same files are read: a link has to work in both places. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '')
    .replaceAll(' ', '-');
}

/** Gives each heading its address, and lists them in order. */
export function nameHeadings(tree: Node): Heading[] {
  const seen = new Map<string, number>();
  return [...walk(tree)]
    .filter((node) => node.type === 'heading')
    .map((node) => {
      const text = textOf(node);
      const base = slug(text);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      const id = count ? `${base}-${count}` : base;
      setAttributes(node, { id });
      return { depth: node.depth ?? 1, text, id };
    });
}
