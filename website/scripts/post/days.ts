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

/** The pull request that CI checks, by its ref. 0 for a branch: what is merged came first. */
export function ownPull(ref: string | undefined): number | undefined {
  return ref === undefined ? undefined : Number(ref.match(/^refs\/pull\/(\d+)\//)?.[1] ?? 0);
}

/**
 * Posts of this copy whose day belongs to another pull request. `own` is the number of the
 * pull request being checked: a later one has to move, an earlier one keeps its day. Only the
 * posts it adds can lose theirs: the others are merged, and anybody can open a pull request.
 */
export function lostDays(posts: PostRead[], claims: Claim[], own?: number) {
  const added = claims.filter(({ pull }) => pull === own).map(({ slug }) => slug);
  const here = daysTaken(posts);
  return claims
    .filter(({ pull }) => own === undefined || pull < own)
    .flatMap(({ day, slug, pull }) => {
      const all = here.get(day) ?? [];
      const mine = own === undefined ? all : all.filter((one) => added.includes(one));
      if (!mine.length || all.includes(slug)) return [];
      return `${mine.join(', ')}: ${day} is taken by ${slug}, in pull request #${pull}. See pnpm post dates`;
    });
}
