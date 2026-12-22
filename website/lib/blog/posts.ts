import { buildTime } from './post/dates.ts';
import { isLive } from './post/live.ts';
import { readPosts } from './post/read.ts';
import { isSample, type Post } from './post/types.ts';

/** Newest first. One without a date is being written, so it comes before all of them. */
export function newestFirst(a: Post, b: Post): number {
  return (b.date ?? '9').localeCompare(a.date ?? '9') || a.slug.localeCompare(b.slug);
}

/** The posts that readers can see at `now`. A mistake in any of them stops the build. */
export function livePosts(now: Date, root?: string): Post[] {
  return allPosts(root).filter((post) => !isSample(post.slug) && isLive(post, now));
}

/** Drafts, samples and posts to come as well. */
export function allPosts(root?: string): Post[] {
  const posts = readPosts(root).map(({ slug, post, problems }) => {
    if (!post) throw new Error(`content/blog/${slug}: ${problems.join('; ')}`);
    return post;
  });
  return posts.toSorted(newestFirst);
}

let built: Post[] | undefined;

/** What readers can see in this build. */
export function publishedPosts(): Post[] {
  built ??= livePosts(buildTime());
  return built;
}

/** What the pages show: while writing, drafts and posts to come as well. */
export function shownPosts(): Post[] {
  return process.env.NODE_ENV === 'development' ? allPosts() : publishedPosts();
}
