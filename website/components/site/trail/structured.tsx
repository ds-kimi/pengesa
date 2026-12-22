import { sitePage } from '../../../lib/seo/pages.ts';
import { structuredData } from '../../../lib/seo/structured.ts';

export function Structured({ data }: { data: Record<string, unknown> }) {
  // `<` would let a title close the script it is written in.
  const text = JSON.stringify({ '@context': 'https://schema.org', ...data });
  return <script type="application/ld+json">{text.replaceAll('<', '\\u003c')}</script>;
}

/** What a page is, for search engines. */
export function PageData({ path }: { path: string }) {
  const data = structuredData(sitePage(path));
  return data ? <Structured data={data} /> : null;
}
