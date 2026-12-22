import { readAuthor } from './authors.ts';
import type { Post } from './post/types.ts';

/** A page below `/blog`: one post, or a list of them. */
export interface BlogPage {
  path: string[];
  posts: Post[];
  post?: Post;
  tag?: string;
  author?: string;
}

/** Every page of the blog. The first is always there, with or without a post. */
export function blogPages(posts: Post[]): BlogPage[] {
  const tags = new Set(posts.flatMap((post) => post.tags));
  const authors = new Set(posts.map(({ author }) => author));
  return [
    { path: [], posts },
    ...posts.map((post) => ({ path: [post.slug], posts, post })),
    ...[...tags].map((tag) => ({
      path: ['tags', tag],
      posts: posts.filter((post) => post.tags.includes(tag)),
      tag,
    })),
    ...[...authors].map((author) => ({
      path: ['authors', author],
      posts: posts.filter((post) => post.author === author),
      author,
    })),
  ];
}

/** What a list says of itself. `label` is its name in the breadcrumbs. */
export function listText({ tag, author }: BlogPage) {
  if (tag) {
    return {
      title: `Articles about ${tag}`,
      label: tag,
      description: `Everything the pengesa blog has on ${tag}, with the code and the measurements, newest first.`,
    };
  }
  if (author) {
    const { name, about } = readAuthor(author);
    return {
      title: `Articles by ${name}`,
      label: name,
      description: `Everything ${name} wrote on the pengesa blog, newest first. ${about}`,
    };
  }
  const description =
    'Security of web apps, with the code, the measurements and what did not work.';
  return { title: 'Blog', label: 'Blog', description };
}
