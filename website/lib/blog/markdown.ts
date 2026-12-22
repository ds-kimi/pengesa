import { parsePost } from '../markdown/parse.ts';
import { type Node, walk } from '../markdown/tree.ts';
import { site } from '../site.ts';
import { ruleOf } from './blocks/rules.ts';
import { attributesOf } from './blocks/value.ts';
import { longDate } from './post/dates.ts';
import type { Post } from './post/types.ts';
import { apart, type Edit, indentEdits } from './words/indent.ts';
import { wordsAround, wordsOf } from './words/words.ts';

/** A block leaves its text and what its attributes say, a figure its description. */
function componentEdits(node: Node, slug: string, from: number, to: number): Edit[] {
  const { name } = node;
  const given = attributesOf(node);
  const first = node.children?.[0]?.position?.start.offset;
  const last = node.children?.at(-1)?.position?.end.offset;
  if (first === undefined || last === undefined) {
    const own = given.description ? `*Figure: ${given.description}*` : '';
    return [{ from, to, text: name && ruleOf(name) ? wordsOf(name, given, slug) : own }];
  }
  const [before, after] = wordsAround(name ?? '', given);
  return [
    { from, to: first, text: before },
    { from: last, to, text: after },
  ];
}

/** Links work from anywhere, and imports are left out. */
function editsOf(node: Node, { body: source, slug }: Post): Edit[] {
  const from = node.position?.start.offset ?? 0;
  const to = node.position?.end.offset ?? 0;
  if (node.type === 'mdxjsEsm' || node.type.endsWith('Expression')) return [{ from, to, text: '' }];
  if (node.type.startsWith('mdxJsx')) {
    return [...componentEdits(node, slug, from, to), ...indentEdits(node, source)];
  }
  if (node.type !== 'link' || !node.url?.startsWith('/')) return [];
  const at = source.lastIndexOf(node.url, to);
  return at < from ? [] : [{ from: at, to: at, text: site.url }];
}

/** The post as plain Markdown, without its imports and components. */
export function postSource(post: Post): string {
  const edits = [...walk(parsePost(post.body))].flatMap((node) => editsOf(node, post));
  let text = post.body;
  for (const { from, to, text: put } of apart(edits).toSorted((a, b) => b.from - a.from)) {
    text = text.slice(0, from) + put + text.slice(to);
  }
  const images = `](${site.url}/media/blog/${post.slug}/`;
  return text
    .replaceAll('](./', images)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The page for a program or an agent. */
export function postMarkdown(post: Post, author: string): string {
  const { title, description, date, updated, interest } = post;
  const days = [date && longDate(date), updated && `updated ${longDate(updated)}`].filter(Boolean);
  const facts = [`By ${author}`, ...days].join(', ');
  const top = [`# ${title}`, `> ${description}`, interest && `Interest declared: ${interest}`];
  return `${[...top, `${facts}. CC BY 4.0.`, postSource(post)].filter(Boolean).join('\n\n')}\n`;
}
