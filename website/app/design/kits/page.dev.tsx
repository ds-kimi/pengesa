import type { Metadata } from 'next';
import { PostArticle } from '../../../components/blog/post/post.tsx';
import { kits } from '../../../lib/blog/post/types.ts';
import { shownPosts } from '../../../lib/blog/posts.ts';

export const metadata: Metadata = { title: 'Kits', robots: { index: false } };

/** Every block in every kit, one under the other. It exists in `pnpm dev` only. */
export default function Kits() {
  const [post] = shownPosts().filter(({ slug }) => slug === '_blocks');
  if (!post) return null;
  return kits.map((kit) => (
    <section key={kit} id={kit} aria-label={kit}>
      <PostArticle post={{ ...post, kit, title: `${kit}: every block of an article` }} posts={[]} />
    </section>
  ));
}
