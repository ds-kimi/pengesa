import { goesLive } from './dates.ts';
import type { PostFields } from './types.ts';

/** Whether readers can see it at `now`. */
export function isLive(post: Pick<PostFields, 'date' | 'draft'>, now: Date): boolean {
  return !post.draft && post.date !== undefined && goesLive(post.date) <= now;
}
