import { site } from '../../site.ts';
import { goesLive } from '../post/dates.ts';
import type { Post } from '../post/types.ts';

export const about = {
  title: 'pengesa blog',
  link: `${site.url}/blog`,
  text: 'Security of web apps, with the code and the measurements.',
};

export const addressOf = (post: Post) => `${about.link}/${post.slug}`;
export const liveOn = (post: Post) => goesLive(post.date ?? '');
