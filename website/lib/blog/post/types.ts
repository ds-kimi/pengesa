/** What the first lines of a post say about it. */
export interface PostFields {
  title: string;
  description: string;
  /** The day it goes live, as `2027-01-12`. A draft can be without one. */
  date?: string;
  updated?: string;
  /** The name of a file of `content/authors/`. */
  author: string;
  tags: string[];
  kit: string;
  /** What the cover shows, for who cannot see it. */
  cover: string;
  draft: boolean;
  /** The employer or the product that the author has an interest in, when the post is about it. */
  interest?: string;
}

export interface Post extends PostFields {
  slug: string;
  /** MDX, with the first lines left empty so that line numbers stay true. */
  body: string;
}

/** The looks a post can have. Two posts that follow each other never share one. */
export const kits = ['weave', 'trace', 'case', 'blueprint', 'ledger', 'gate'] as const;

export const postsFolder = 'content/blog';
/** Copied by `pnpm post new`. It shows in development and is never published. */
export const examplePost = '_example';
/** The example, and the page with every block: neither is published, nor takes a day. */
export const isSample = (slug: string): boolean => slug.startsWith('_');
