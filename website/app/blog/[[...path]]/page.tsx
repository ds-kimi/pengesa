import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ListPage } from '../../../components/blog/list.tsx';
import { PostArticle } from '../../../components/blog/post/post.tsx';
import { type BlogPage, blogPages, listText } from '../../../lib/blog/pages.ts';
import { shownPosts } from '../../../lib/blog/posts.ts';

interface Props {
  params: Promise<{ path?: string[] }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return blogPages(shownPosts()).map(({ path }) => ({ path }));
}

async function asked({ params }: Props): Promise<BlogPage> {
  const { path = [] } = await params;
  const found = blogPages(shownPosts()).find((page) => page.path.join('/') === path.join('/'));
  return found ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await asked(props);
  const address = ['/blog', ...page.path].join('/');
  const feeds = {
    'application/rss+xml': '/blog/rss.xml',
    'application/feed+json': '/blog/feed.json',
  };
  if (page.post) {
    const { title, description } = page.post;
    const types = { ...feeds, 'text/markdown': `${address}.md` };
    return { title, description, alternates: { canonical: address, types } };
  }
  const { title, description } = listText(page);
  return {
    title,
    description,
    alternates: { canonical: address, types: feeds },
    // A short list of a tag only repeats the main one.
    ...(page.tag && page.posts.length < 3 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function Page(props: Props) {
  const page = await asked(props);
  if (page.post) return <PostArticle post={page.post} posts={shownPosts()} />;
  const { title, description, label } = listText(page);
  const here = { path: ['/blog', ...page.path].join('/'), label };
  const trail = page.path.length ? [{ path: '/blog', label: 'Blog' }, here] : [here];
  return (
    <ListPage title={title} trail={trail} posts={page.posts}>
      <p>{description}</p>
    </ListPage>
  );
}
