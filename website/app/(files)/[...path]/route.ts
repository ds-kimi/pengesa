import { readAuthor } from '../../../lib/blog/authors.ts';
import { postMarkdown } from '../../../lib/blog/markdown.ts';
import { shownPosts } from '../../../lib/blog/posts.ts';
import { pageMarkdown } from '../../../lib/docs/markdown.ts';
import { docPages } from '../../../lib/docs/pages.ts';
import { changelogMarkdown, readReleases } from '../../../lib/history/releases.ts';

// Every page is also a Markdown file, at the same address with `.md` at the end.
export const dynamic = 'force-static';
export const dynamicParams = false;

function files(): Map<string, () => string> {
  const docs = docPages.map((page) => [page.path, () => pageMarkdown(page)] as const);
  const posts = shownPosts().map(
    (post) =>
      [`/blog/${post.slug}`, () => postMarkdown(post, readAuthor(post.author).name)] as const,
  );
  return new Map([...docs, ...posts, ['/changelog', () => changelogMarkdown(readReleases())]]);
}

export function generateStaticParams() {
  return [...files().keys()].map((path) => ({ path: `${path}.md`.split('/').slice(1) }));
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const text = files().get(`/${path.join('/').replace(/\.md$/, '')}`);
  if (!text) return new Response('Not found', { status: 404 });
  return new Response(text(), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
}
