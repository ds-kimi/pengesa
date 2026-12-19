import type { SecurityEvent } from '@pengesa/core';

const UNITS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

/**
 * A point in time from `30m`, `24h`, `7d`, `2w` (that long before `now`) or
 * an ISO date. Throws with the accepted forms for anything else.
 */
export function parseTime(text: string, now: Date = new Date()): Date {
  const relative = /^(\d+)([mhdw])$/.exec(text);
  if (relative) {
    return new Date(now.getTime() - Number(relative[1]) * (UNITS[relative[2] as string] ?? 0));
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime()))
    throw new Error(`"${text}" is not a time: use 30m, 24h, 7d, 2w or a date like 2026-12-01`);
  return date;
}

/** Events with `since <= time < until`; either bound may be missing. */
export function within(
  events: readonly SecurityEvent[],
  since: Date | undefined,
  until: Date | undefined,
): SecurityEvent[] {
  return events.filter((event) => {
    const time = Date.parse(event.time);
    return (!since || time >= since.getTime()) && (!until || time < until.getTime());
  });
}
