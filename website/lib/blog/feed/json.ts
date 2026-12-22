import { site } from '../../site.ts';
import { readAuthor } from '../authors.ts';
import { postSource } from '../markdown.ts';
import { goesLive } from '../post/dates.ts';
import type { Post } from '../post/types.ts';
import { about, addressOf, liveOn } from './about.ts';

/** https://www.jsonfeed.org/version/1.1/ */
export function jsonFeed(posts: Post[]) {
  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: about.title,
    home_page_url: about.link,
    feed_url: `${about.link}/feed.json`,
    description: about.text,
    language: 'en',
    items: posts.map((post) => ({
      id: addressOf(post),
      url: addressOf(post),
      title: post.title,
      summary: post.description,
      content_text: postSource(post),
      date_published: liveOn(post).toISOString(),
      ...(post.updated ? { date_modified: goesLive(post.updated).toISOString() } : {}),
      authors: [
        { name: readAuthor(post.author).name, url: `${site.url}/blog/authors/${post.author}` },
      ],
      tags: post.tags,
    })),
  };
}
