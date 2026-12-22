import { jsonFeed } from '../../../lib/blog/feed/json.ts';
import { publishedPosts } from '../../../lib/blog/posts.ts';

export const dynamic = 'force-static';

export function GET() {
  return Response.json(jsonFeed(publishedPosts()));
}
