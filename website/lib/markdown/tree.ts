/** The part of a Markdown syntax tree that the site reads or changes. */
export interface Node {
  type: string;
  value?: string;
  url?: string;
  alt?: string | null;
  lang?: string | null;
  /** What follows the language of a code block. */
  meta?: string | null;
  depth?: number;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  data?: { hProperties?: Record<string, string> };
}

export function* walk(node: Node): Generator<Node> {
  yield node;
  for (const child of node.children ?? []) yield* walk(child);
}

export function textOf(node: Node): string {
  if (node.value !== undefined) return node.value;
  return (node.children ?? []).map(textOf).join('');
}

/** Attributes for the element that this node becomes. */
export function setAttributes(node: Node, attributes: Record<string, string>): void {
  node.data = { ...node.data, hProperties: { ...node.data?.hProperties, ...attributes } };
}
