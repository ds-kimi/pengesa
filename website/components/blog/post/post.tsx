import { neighboursIn, relatedTo } from '../../../lib/blog/around.ts';
import { readAuthor } from '../../../lib/blog/authors.ts';
import { type Post, postsFolder } from '../../../lib/blog/post/types.ts';
import { editOnGitHub } from '../../../lib/site.ts';
import docs from '../../docs/docs.module.css';
import { Contents } from '../../docs/page/around.tsx';
import prose from '../../docs/prose.module.css';
import { Breadcrumbs } from '../../site/trail/breadcrumbs.tsx';
import { PageData } from '../../site/trail/structured.tsx';
import { CopyPage } from '../../ui/button/copy-page.tsx';
import styles from '../blog.module.css';
import { Cover } from '../kits/covers/cover.tsx';
import { PostList } from '../list.tsx';
import { renderPost } from './content.tsx';
import { Facts } from './facts.tsx';
import '../kits/kits.css';

function Neighbours({ post, posts }: { post: Post; posts: Post[] }) {
  const { newer, older } = neighboursIn(posts, post);
  if (!newer && !older) return null;
  return (
    <nav aria-label="Previous and next article" className={docs.neighbours}>
      {older ? (
        <a href={`/blog/${older.slug}`} rel="prev">
          <span>Before this one</span> {older.title}
        </a>
      ) : null}
      {newer ? (
        <a href={`/blog/${newer.slug}`} rel="next">
          <span>After this one</span> {newer.title}
        </a>
      ) : null}
    </nav>
  );
}

function Closing({ post, posts }: { post: Post; posts: Post[] }) {
  const { name, about } = readAuthor(post.author);
  const related = relatedTo(post, posts);
  return (
    <footer className={styles.closing}>
      <p>
        <a href={`/blog/authors/${post.author}`}>{name}</a>: {about}
      </p>
      {post.interest ? <p>Interest declared: {post.interest}</p> : null}
      <p>
        The text is under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
      </p>
      {related.length ? (
        <section>
          <h2>On the same subject</h2>
          <PostList posts={related} heading="h3" />
        </section>
      ) : null}
      <Neighbours post={post} posts={posts} />
    </footer>
  );
}

function Top({ post, path }: { post: Post; path: string }) {
  return (
    <>
      <h1>{post.title}</h1>
      <p className={styles.lead}>{post.description}</p>
      <div className={docs.actions}>
        <CopyPage address={`${path}.md`} />
        <a href={editOnGitHub(`website/${postsFolder}/${post.slug}/index.mdx`)}>Edit on GitHub</a>
      </div>
    </>
  );
}

export async function PostArticle({ post, posts }: { post: Post; posts: Post[] }) {
  const { headings, body } = await renderPost(post);
  const path = `/blog/${post.slug}`;
  const trail = [
    { path: '/blog', label: 'Blog' },
    { path, label: post.title },
  ];
  return (
    <div data-kit={post.kit}>
      <Cover post={post} />
      <div className={styles.post}>
        <Breadcrumbs trail={trail} />
        <PageData path={path} />
        <Facts post={post} />
        <Contents headings={headings} />
        <article>
          <Top post={post} path={path} />
          <div className={prose.prose} data-text>
            {body}
          </div>
          <Closing post={post} posts={posts} />
        </article>
      </div>
    </div>
  );
}
