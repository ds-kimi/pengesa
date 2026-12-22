import type { Metadata } from 'next';
import { site } from '../site.ts';
import { type SitePage, sitePage } from './pages.ts';
import { sharePath, shareSize } from './share/size.ts';

const feeds = {
  'application/rss+xml': '/blog/rss.xml',
  'application/feed+json': '/blog/feed.json',
};

/** The same page as Markdown. */
export function markdownPath(path: string): string {
  return path === '/' ? '/index.md' : `${path}.md`;
}

function openGraph({ path, title, description, changed, post }: SitePage): Metadata['openGraph'] {
  const alt = post?.cover ?? title;
  const common = {
    title,
    description,
    url: path,
    siteName: site.name,
    locale: 'en_US',
    images: [{ url: sharePath(path), ...shareSize, alt }],
  };
  if (!post) return { ...common, type: 'website' };
  const { date, author, tags } = post;
  return {
    ...common,
    type: 'article',
    ...(date ? { publishedTime: date } : {}),
    ...(changed ? { modifiedTime: changed } : {}),
    authors: [`${site.url}/blog/authors/${author}`],
    tags,
  };
}

/** With the name of the site behind it, when a search engine would still show it whole. */
function tabTitle({ path, title }: SitePage): Metadata['title'] {
  const whole = `${title} · ${site.name}`;
  return path === '/' || whole.length > 60 ? { absolute: title } : title;
}

export function metadataOf(path: string): Metadata {
  const page = sitePage(path);
  const { description, hidden } = page;
  const types = {
    'text/markdown': markdownPath(path),
    ...(path.startsWith('/blog') ? feeds : {}),
  };
  return {
    title: tabTitle(page),
    description,
    alternates: { canonical: path, types },
    openGraph: openGraph(page),
    twitter: { card: 'summary_large_image' },
    ...(hidden ? { robots: { index: false, follow: true } } : {}),
  };
}
