import { type Node, setAttributes, walk } from './tree.ts';

const LANGUAGES: Record<string, string> = {
  sh: 'Terminal',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  js: 'JavaScript',
  json: 'JSON',
  yaml: 'YAML',
  sql: 'SQL',
  console: 'Terminal',
};
/** What the word after the language says of an example. The tests replay those of the rules. */
const NOTES: Record<string, string> = {
  reported: 'Reported',
  allowed: 'Not reported',
  config: 'pengesa config',
};
const PATH_COMMENT = /^(?:\/\/|#) ((?:[\w.@[\]()-]+\/)*[\w.[\]-]+\.\w+)\n+/;
const COMMAND = /^(?:\$ |[A-Z_]+=\S+ )?(?:npx|npm|pnpm|node) /;

function nameNote(note?: string | null): string | undefined {
  return NOTES[note?.split(' ')[0] ?? ''];
}

/** A first line that only says the file becomes the name of the block. */
export function nameCode(text: string, lang?: string | null): { name: string; text: string } {
  const path = text.match(PATH_COMMENT);
  if (path?.[1]) return { name: path[1], text: text.slice(path[0].length) };
  const command = !lang && COMMAND.test(text);
  return { name: command ? 'Terminal' : (LANGUAGES[lang ?? ''] ?? 'Text'), text };
}

export function nameCodeBlocks(tree: Node): void {
  for (const node of walk(tree)) {
    if (node.type !== 'code') continue;
    const { name, text } = nameCode(node.value ?? '', node.lang);
    node.value = text;
    setAttributes(node, { 'data-name': nameNote(node.meta) ?? name });
  }
}
