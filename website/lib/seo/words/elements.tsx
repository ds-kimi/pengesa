import type { ReactElement, ReactNode } from 'react';
import { site } from '../../site.ts';
import { figureWords } from './figures.ts';

type Props = Record<string, unknown> & { children?: ReactNode };

const SKIPPED = new Set(['nav', 'script', 'noscript', 'button', 'svg']);

/** What stands around the text of an element. The others only leave their text. */
const AROUND: Record<string, [string, string]> = {
  h1: ['\n\n# ', '\n\n'],
  h2: ['\n\n## ', '\n\n'],
  h3: ['\n\n### ', '\n\n'],
  p: ['\n\n', '\n\n'],
  div: ['\n\n', '\n\n'],
  section: ['\n\n', '\n\n'],
  ul: ['\n\n', '\n\n'],
  ol: ['\n\n', '\n\n'],
  dt: ['\n\n**', '**\n\n'],
  dd: ['\n\n', '\n\n'],
  figcaption: ['\n\n**', '**\n\n'],
  strong: ['**', '**'],
  code: ['`', '`'],
};

function addressOf(href: string): string {
  if (!href.startsWith('/')) return href;
  return site.url + (/\.\w+$|^\/$/.test(href) ? href : href.replace(/(?=#|$)/, '.md'));
}

function written(type: string, props: Props, text: string): string {
  if (type === 'a') return `[${text.trim()}](${addressOf(String(props.href))})`;
  if (type === 'li') return `\n- ${tidy(text).replace(/\n+/g, '\n  ')}`;
  if (type === 'pre') return `\n\n\`\`\`text\n${text.replace(/^`|`$/g, '')}\n\`\`\`\n\n`;
  const [before, after] = AROUND[type] ?? ['', ''];
  return before + text + after;
}

/** The words of a page, from the same elements that draw it, so that both always agree. */
export async function wordsOfElement(given: ReactNode | Promise<ReactNode>): Promise<string> {
  const node = await given;
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return (await Promise.all(node.map(wordsOfElement))).join('');
  if (!node || typeof node !== 'object' || !('props' in node)) return '';
  const { type, props } = node as ReactElement<Props>;
  const figure = figureWords(type, props);
  if (figure !== undefined) return figure;
  if (typeof type === 'string' && SKIPPED.has(type)) return '';
  // Code of the browser cannot be called here: it leaves what it holds.
  if (typeof type === 'function' && !('$$typeof' in type)) {
    return wordsOfElement((type as (props: Props) => ReactNode)(props));
  }
  const text = await wordsOfElement(props.children);
  return typeof type === 'string' ? written(type, props, text) : text;
}

export function tidy(text: string): string {
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
