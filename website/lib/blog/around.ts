import type { Post } from './post/types.ts';
import { newestFirst } from './posts.ts';

// Posts are compared by address: a draft is read again for its page, and is then another object.

/** The posts to read after this one: those with the most tags in common, then the newest. */
export function relatedTo(post: Post, posts: Post[], most = 2): Post[] {
  const shared = (other: Post) => other.tags.filter((tag) => post.tags.includes(tag)).length;
  return posts
    .filter((other) => other.slug !== post.slug && shared(other) > 0)
    .toSorted((a, b) => shared(b) - shared(a) || newestFirst(a, b))
    .slice(0, most);
}

/** The posts before and after this one, in time. */
export function neighboursIn(posts: Post[], post: Post) {
  const at = posts.findIndex(({ slug }) => slug === post.slug);
  return { newer: at > 0 ? posts[at - 1] : undefined, older: posts[at + 1] };
}

/** Whole minutes, at 220 words a minute. Code is read at another pace, and not counted. */
export function readingMinutes(markdown: string): number {
  const words = markdown.replace(/^```[\s\S]*?^```/gm, '').split(/\s+/).length;
  return Math.max(1, Math.round(words / 220));
}
