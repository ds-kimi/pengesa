import { readAuthor } from '../../../lib/blog/authors.ts';
import { postMarkdown } from '../../../lib/blog/markdown.ts';
import { pageMarkdown } from '../../../lib/docs/markdown.ts';
import { featuresMarkdown } from '../../../lib/features/list.ts';
import { changelogMarkdown, readReleases } from '../../../lib/history/releases.ts';
import { markdownPath } from '../../../lib/seo/metadata.ts';
import { type SitePage, sitePages } from '../../../lib/seo/pages.ts';
import { tidy, wordsOfElement } from '../../../lib/seo/words/elements.tsx';
import Blog from '../../blog/[[...path]]/page.tsx';
import Contributors from '../../contributors/page.tsx';
import Home from '../../page.tsx';
import Playground from '../../playground/page.tsx';

// Every page is also a Markdown file, at the same address with `.md` at the end.
export const dynamic = 'force-static';
export const dynamicParams = false;

function drawn(path: string) {
  if (path === '/') return Home();
  if (path === '/playground') return Playground();
  if (path === '/contributors') return Contributors();
  return Blog({ params: Promise.resolve({ path: path.split('/').slice(2) }) });
}

/** From the source of the page when that is Markdown, else from the page itself. */
async function textOf({ path, doc, post }: SitePage): Promise<string> {
  if (doc) return pageMarkdown(doc);
  if (post) return postMarkdown(post, readAuthor(post.author).name);
  if (path === '/features') return featuresMarkdown();
  if (path === '/changelog') return changelogMarkdown(readReleases());
  return `${tidy(await wordsOfElement(drawn(path)))}\n`;
}

export function generateStaticParams() {
  return sitePages().map(({ path }) => ({ path: markdownPath(path).split('/').slice(1) }));
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const asked = `/${(await params).path.join('/')}`;
  const page = sitePages().find(({ path }) => markdownPath(path) === asked);
  if (!page) return new Response('Not found', { status: 404 });
  return new Response(await textOf(page), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
}
