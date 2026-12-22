import { pageMarkdown } from '../../../lib/docs/markdown.ts';
import { docPages } from '../../../lib/docs/pages.ts';

// Every page is also a Markdown file, at the same address with `.md` at the end.
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return docPages.map(({ path }) => ({ path: `${path}.md`.split('/').slice(1) }));
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const page = docPages.find((one) => `${one.path}.md` === `/${path.join('/')}`);
  if (!page) return new Response('Not found', { status: 404 });
  return new Response(pageMarkdown(page), {
    headers: { 'content-type': 'text/markdown; charset=utf-8' },
  });
}
