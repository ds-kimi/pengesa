import { readingMinutes } from '../../../lib/blog/around.ts';
import { readAuthor } from '../../../lib/blog/authors.ts';
import { postSource } from '../../../lib/blog/markdown.ts';
import { buildTime, longDate } from '../../../lib/blog/post/dates.ts';
import { isLive } from '../../../lib/blog/post/live.ts';
import type { Post } from '../../../lib/blog/post/types.ts';
import styles from '../blog.module.css';

export function Day({ day }: { day: string }) {
  return <time dateTime={day}>{longDate(day)}</time>;
}

/** Only while writing: such a post is not in the build. */
export function Waiting({ post }: { post: Post }) {
  if (isLive(post, buildTime())) return null;
  return <strong>{post.draft ? 'Draft' : 'Not live yet'}</strong>;
}

export function Tags({ tags }: { tags: string[] }) {
  return (
    <ul className={styles.tags} aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          <a href={`/blog/tags/${tag}`}>{tag}</a>
        </li>
      ))}
    </ul>
  );
}

/** Who wrote it, when, and how long it takes: beside the text, or above it on a phone. */
export function Facts({ post }: { post: Post }) {
  const { author, date, updated, tags } = post;
  return (
    <div className={styles.facts}>
      <Waiting post={post} />
      <p>
        By <a href={`/blog/authors/${author}`}>{readAuthor(author).name}</a>
      </p>
      {date ? <Day day={date} /> : null}
      {updated ? (
        <p>
          Updated <Day day={updated} />
        </p>
      ) : null}
      <p>{readingMinutes(postSource(post))} min read</p>
      <Tags tags={tags} />
    </div>
  );
}
