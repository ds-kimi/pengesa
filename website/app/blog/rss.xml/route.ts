import { rssFeed } from '../../../lib/blog/feed/rss.ts';
import { publishedPosts } from '../../../lib/blog/posts.ts';

export const dynamic = 'force-static';

export function GET() {
  return new Response(rssFeed(publishedPosts()), {
    headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
  });
}
