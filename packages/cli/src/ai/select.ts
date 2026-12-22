import { resolve } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { DEFAULT_EVENTS_FILE } from '@pengesa/node';
import { readEvents } from '../events/read/files.ts';
import { parseTime, within } from '../events/summary/period.ts';

export interface Selection {
  files: readonly string[];
  since: string;
  /** For explain and suggest: 1 is the newest event. */
  event: number;
  /** For triage: newest flagged events sent at most. */
  limit: number;
}

/** The events of the period, oldest first. */
export function eventsOf(
  selection: Selection,
  cwd: string,
): { events: SecurityEvent[]; period: string } {
  const files = selection.files.length ? selection.files : [DEFAULT_EVENTS_FILE];
  const until = new Date();
  const since = parseTime(selection.since, until);
  const events = within(readEvents(files.map((f) => resolve(cwd, f))), since, until);
  return { events, period: `${since.toISOString()} to ${until.toISOString()}` };
}

/** The `n`th newest event; throws with how many there are when out of range. */
export function nthNewest(events: readonly SecurityEvent[], n: number): SecurityEvent {
  const event = events[events.length - n];
  if (!Number.isInteger(n) || n < 1 || !event)
    throw new Error(
      `--event ${n}: there are ${events.length} events in this period (1 is the newest)`,
    );
  return event;
}

/** Past this, the answer of the model would be cut and could not be read. */
const MOST = 200;

/** Flagged events only, newest `limit`: what triage is for. Blocks need no verdict to act on. */
export function toTriage(events: readonly SecurityEvent[], limit: number): SecurityEvent[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > MOST)
    throw new Error(`--limit: give a number from 1 to ${MOST}`);
  return events.filter((event) => event.type === 'flag').slice(-limit);
}
