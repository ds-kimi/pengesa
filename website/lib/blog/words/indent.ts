import type { Node } from '../../markdown/tree.ts';

export interface Edit {
  from: number;
  to: number;
  text: string;
}

const columnOf = (source: string, at: number) => at - source.lastIndexOf('\n', at - 1) - 1;

/**
 * What a block holds is indented in the source, and the block goes away. Left where they are, the
 * items of a list after the first would be read as a list inside it.
 */
export function indentEdits(node: Node, source: string): Edit[] {
  const start = node.position?.start.offset ?? 0;
  const first = node.children?.[0]?.position?.start.offset ?? start;
  const last = node.children?.at(-1)?.position?.end.offset ?? first;
  const deep = columnOf(source, first);
  if (!deep || !source.slice(start, first).includes('\n')) return [];
  return [...source.slice(first, last).matchAll(new RegExp(`(?<=\\n) {1,${deep}}`, 'g'))].map(
    ({ 0: spaces, index }) => ({
      from: first + index,
      to: first + index + spaces.length,
      text: '',
    }),
  );
}

/** Edits that do not cross: a line in two blocks is moved once, and not where a tag goes away. */
export function apart(edits: Edit[]): Edit[] {
  const inside = (a: Edit, b: Edit) =>
    b.from <= a.from && a.to <= b.to && b.to - b.from > a.to - a.from && a.text === '';
  const seen = new Map(edits.map((edit) => [`${edit.from} ${edit.to} ${edit.text}`, edit]));
  const once = [...seen.values()];
  return once.filter((edit) => edit.from === edit.to || !once.some((other) => inside(edit, other)));
}
