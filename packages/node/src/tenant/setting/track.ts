import {
  fail,
  type Held,
  type Lapse,
  lapseAfter,
  lostState,
  newState,
  type Ran,
  run,
  type SettingState,
  type Statement,
} from '@pengesa/core';
import { state } from '../../runtime/runtime.ts';

/** How a text ended: `lost` when nobody can say whether the server ran it. */
export type Outcome = 'done' | 'failed' | 'lost';

export interface Sent {
  statements: readonly Statement[];
  outcome?: Outcome;
}

/** The setting on one connection, followed from what the application sends on it. */
export interface Track {
  readonly setting: string;
  /** What RESET brings back. */
  readonly initial: Held;
  /** After the last text the server answered. */
  confirmed: SettingState;
  /** After every text sent, if the server takes them all. */
  expected: SettingState;
  lapse: Lapse;
  /** Sent and not answered yet, oldest first: a connection is a queue. */
  readonly waiting: Sent[];
  /** A query is being handed to the driver: a second hook on the same client leaves it alone. */
  busy?: boolean;
}

/** What is read of a client of `pg`. */
interface Client {
  _connecting?: unknown;
  _connected?: unknown;
  connectionParameters?: { options?: unknown };
}

const TRACKS = 'node.tenant.setting';

/** One list for the process: two copies of pengesa follow a connection once. */
function tracks(): WeakMap<object, Track> {
  const slots = state().slots;
  let all = slots.get(TRACKS) as WeakMap<object, Track> | undefined;
  if (!all) {
    all = new WeakMap();
    slots.set(TRACKS, all);
  }
  return all;
}

/**
 * The track of a client. One first seen after it connected may hold anything
 * already; `connects` says that it is only connecting now.
 */
export function trackOf(client: object, setting: string, connects = false): Track {
  const known = tracks().get(client);
  if (known?.setting === setting) return known;
  const { _connecting, _connected, connectionParameters } = client as Client;
  const isNew = !known && (connects || (_connecting === false && _connected === false));
  // `options: '-c app.tenant_id=...'` gives it a value from the start.
  const options = String(connectionParameters?.options ?? '').toLowerCase();
  const initial = options.includes(setting) ? undefined : null;
  const first = isNew ? newState(initial) : lostState();
  const track: Track = {
    setting,
    initial,
    confirmed: first,
    expected: first,
    lapse: undefined,
    waiting: [],
  };
  tracks().set(client, track);
  return track;
}

/** Notes a text handed to the driver, with what it does if the server takes it. */
export function noteSent(track: Track, statements: readonly Statement[], ran: Ran): Sent {
  // Only the changes are needed from here on, and a queue can be long.
  const sent: Sent = { statements: statements.map(({ changes }) => ({ lexemes: [], changes })) };
  track.lapse = lapseAfter(track.expected, track.lapse, statements, ran);
  track.expected = ran.after;
  track.waiting.push(sent);
  return sent;
}

function answered(from: SettingState, { statements, outcome }: Sent): SettingState {
  if (outcome === 'done') return run(from, statements).after;
  if (outcome === 'failed') return fail(from, statements);
  const changes = statements.some((statement) => statement.changes.length);
  return changes || from.tx ? lostState() : from;
}

/** Notes how a text ended. After one the server did not take, the rest is worked out again. */
export function settle(track: Track, sent: Sent, outcome: Outcome): void {
  if (sent.outcome) return;
  sent.outcome = outcome;
  let again = false;
  while (track.waiting[0]?.outcome) {
    const first = track.waiting.shift() as Sent;
    const before = track.confirmed;
    track.confirmed = answered(before, first);
    // Thousands may fail one after the other, and most of them change nothing.
    const changes = first.statements.some((statement) => statement.changes.length);
    again ||= first.outcome !== 'done' && (changes || track.confirmed !== before);
  }
  if (!again) return;
  track.expected = track.waiting.reduce(
    (from, { statements }) => run(from, statements).after,
    track.confirmed,
  );
  if (track.expected.now !== null) track.lapse = undefined;
}
