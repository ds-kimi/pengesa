import { type BlogPage, blogPages, listText } from '../blog/pages.ts';
import type { Post } from '../blog/post/types.ts';
import { shownPosts } from '../blog/posts.ts';
import { type DocPage, docPages } from '../docs/pages.ts';
import { docChanged, listChanged, postChanged } from './dates.ts';
import { ownPages } from './own.ts';

/** What the site says of a page to the machines that read it. */
export interface SitePage {
  path: string;
  title: string;
  description: string;
  /** The day its text last changed. Nothing while it is not committed. */
  changed: string | undefined;
  /** Left out of the sitemap, and asks not to be indexed. */
  hidden?: boolean;
  doc?: DocPage;
  post?: Post;
}

function docPage(doc: DocPage): SitePage {
  const { path, title, description } = doc;
  return { path, title, description, changed: docChanged(doc), doc };
}

function blogPage(page: BlogPage): SitePage {
  const path = ['/blog', ...page.path].join('/');
  const { post, posts, tag } = page;
  if (post) {
    const { title, description } = post;
    return { path, title, description, changed: postChanged(post), post };
  }
  const { title: heading, description } = listText(page);
  const title = page.path.length ? heading : 'Blog: web app security, measured';
  // A short list of a tag only repeats the main one.
  const hidden = tag !== undefined && posts.length < 3;
  return { path, title, description, changed: listChanged(posts), hidden };
}

let all: SitePage[] | undefined;

/** Every page, in the order somebody would read them. Only the 404 is not here. */
export function sitePages(): SitePage[] {
  // While writing, a page is read again each time.
  if (all && process.env.NODE_ENV === 'production') return all;
  const [home, playground, ...others] = ownPages();
  all = [
    home,
    playground,
    ...docPages.map(docPage),
    ...blogPages(shownPosts()).map(blogPage),
    ...others,
  ].filter((page) => page !== undefined);
  return all;
}

export function sitePage(path: string): SitePage {
  const found = sitePages().find((page) => page.path === path);
  if (!found) throw new Error(`${path} is not in the list of pages: lib/seo/own.ts`);
  return found;
}
