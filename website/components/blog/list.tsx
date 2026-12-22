import type { ReactNode } from 'react';
import type { Post } from '../../lib/blog/post/types.ts';
import { fileOnGitHub } from '../../lib/site.ts';
import { Breadcrumbs, type Crumb } from '../site/trail/breadcrumbs.tsx';
import styles from './blog.module.css';
import { Day, Tags, Waiting } from './post/facts.tsx';

export function PostList({
  posts,
  heading: Title = 'h2',
}: {
  posts: Post[];
  heading?: 'h2' | 'h3';
}) {
  return (
    <ol className={styles.list}>
      {posts.map((post) => (
        <li key={post.slug}>
          <div className={styles.when}>
            {post.date ? <Day day={post.date} /> : null} <Waiting post={post} />
          </div>
          <div>
            <Title>
              <a href={`/blog/${post.slug}`}>{post.title}</a>
            </Title>
            <p>{post.description}</p>
            <Tags tags={post.tags} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Nothing() {
  return (
    <p>
      The first articles are being written. Until then,{' '}
      <a href="/docs/limits">what pengesa misses</a> and{' '}
      <a href="/docs/benchmarks">how it was measured</a> are the parts most worth reading.
    </p>
  );
}

interface ListPageProps {
  title: string;
  trail: Crumb[];
  posts: Post[];
  children: ReactNode;
}

/** All articles, or those of a tag or an author. */
export function ListPage({ title, trail, posts, children }: ListPageProps) {
  return (
    <div className={styles.page}>
      <Breadcrumbs trail={trail} />
      <h1>{title}</h1>
      {children}
      {posts.length ? <PostList posts={posts} /> : <Nothing />}
      <p>
        Follow by <a href="/blog/rss.xml">RSS</a> or <a href="/blog/feed.json">JSON feed</a>, or{' '}
        <a href={fileOnGitHub('website/content/CONTRIBUTING.md')}>propose an article</a>.
      </p>
    </div>
  );
}
