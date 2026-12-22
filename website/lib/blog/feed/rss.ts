import { readAuthor } from '../authors.ts';
import type { Post } from '../post/types.ts';
import { about, addressOf, liveOn } from './about.ts';

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const inXml = (text: string) => text.replace(/[&<>"]/g, (sign) => escapes[sign] ?? sign);

function rssItem(post: Post): string {
  return `    <item>
      <title>${inXml(post.title)}</title>
      <link>${addressOf(post)}</link>
      <guid>${addressOf(post)}</guid>
      <pubDate>${liveOn(post).toUTCString()}</pubDate>
      <dc:creator>${inXml(readAuthor(post.author).name)}</dc:creator>
      <description>${inXml(post.description)}</description>
${post.tags.map((tag) => `      <category>${tag}</category>`).join('\n')}
    </item>`;
}

export function rssFeed(posts: Post[]): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${about.title}</title>
    <link>${about.link}</link>
    <description>${about.text}</description>
    <language>en</language>
    <atom:link href="${about.link}/rss.xml" rel="self" type="application/rss+xml" />
${posts.map(rssItem).join('\n')}
  </channel>
</rss>
`;
}
