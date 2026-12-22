import { dayAfter, goesLive } from '../../lib/blog/post/dates.ts';
import { daysTaken, type PostRead } from '../../lib/blog/post/read.ts';
import type { Claim } from './github.ts';

export interface Day {
  day: string;
  /** Who has it. Nothing when it is free. */
  taken?: string;
}

/** The coming days on which a post can still go live, and who has each. */
export function comingDays(posts: PostRead[], claims: Claim[], now: Date, count = 21): Day[] {
  const today = now.toISOString().slice(0, 10);
  const first = goesLive(today) > now ? today : dayAfter(today, 1);
  const here = daysTaken(posts);
  return Array.from({ length: count }, (_, at) => {
    const day = dayAfter(first, at);
    const claim = claims.find((one) => one.day === day);
    const slug = here.get(day)?.[0];
    if (slug) return { day, taken: slug };
    return claim
      ? { day, taken: `${claim.slug}, pull request #${claim.pull} by ${claim.by}` }
      : { day };
  });
}

/**
 * Posts of this copy whose day belongs to another pull request. `own` is the number of the
 * pull request being checked: a later one has to move, an earlier one keeps its day.
 */
export function lostDays(posts: PostRead[], claims: Claim[], own = Number.POSITIVE_INFINITY) {
  const here = daysTaken(posts);
  return claims
    .filter(({ day, slug, pull }) => pull < own && here.has(day) && !here.get(day)?.includes(slug))
    .map(({ day, slug, pull }) => {
      const mine = here.get(day)?.join(', ');
      return `${mine}: ${day} is taken by ${slug}, in pull request #${pull}. See pnpm post dates`;
    });
}
