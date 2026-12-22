import { common, createLowlight } from 'lowlight';
import { type Node, textOf } from './tree.ts';

export interface Piece {
  text: string;
  role?: 'word' | 'string' | 'comment';
}

const lowlight = createLowlight(common);

// The names of highlight.js, reduced to the roles of the design.
const ROLES: Record<string, Piece['role']> = {
  'hljs-keyword': 'word',
  'hljs-literal': 'word',
  'hljs-attr': 'word',
  'hljs-string': 'string',
  'hljs-regexp': 'string',
  'hljs-number': 'string',
  'hljs-comment': 'comment',
};

interface Element extends Node {
  properties?: { className?: string[] };
}

function* pieces(node: Element, outer?: Piece['role']): Generator<Piece> {
  const role = (node.properties?.className ?? []).map((name) => ROLES[name]).find(Boolean) ?? outer;
  // Code inside a template string is code again.
  const inner = node.properties?.className?.includes('hljs-subst') ? undefined : role;
  if (!node.children) yield inner ? { text: textOf(node), role: inner } : { text: textOf(node) };
  for (const child of node.children ?? []) yield* pieces(child, inner);
}

/** `text` cut into pieces. In a language that is not known, there is one. */
export function highlight(text: string, lang?: string): Piece[] {
  if (!lang || !lowlight.registered(lang)) return [{ text }];
  return [...pieces(lowlight.highlight(lang, text) as Element)];
}
