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

/** Neighbours of one role are one piece: the browser has fewer elements to go through. */
function join(all: Iterable<Piece>): Piece[] {
  const joined: Piece[] = [];
  for (const piece of all) {
    const last = joined.at(-1);
    if (last && last.role === piece.role) last.text += piece.text;
    else joined.push(piece);
  }
  return joined;
}

/** What somebody typed after `$ `, and what the machine answered. */
function consolePieces(text: string): Piece[] {
  return text.split(/^/m).flatMap((line): Piece[] => {
    if (!line.startsWith('$ ')) return [{ text: line }];
    return [
      { text: '$ ', role: 'comment' },
      { text: line.slice(2), role: 'word' },
    ];
  });
}

/** What the copy button gives: of a console, only the commands. */
export function copied(text: string, lang?: string): string {
  if (lang !== 'console') return text;
  const typed = text.split('\n').filter((line) => line.startsWith('$ '));
  return typed.map((line) => line.slice(2)).join('\n');
}

/** `text` cut into pieces. In a language that is not known, there is one. */
export function highlight(text: string, lang?: string): Piece[] {
  if (lang === 'console') return join(consolePieces(text));
  if (!lang || !lowlight.registered(lang)) return [{ text }];
  return join(pieces(lowlight.highlight(lang, text) as Element));
}
