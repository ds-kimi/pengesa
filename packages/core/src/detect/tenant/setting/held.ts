/**
 * What the setting holds: a text, null when it holds nothing (never set, or
 * empty: Postgres leaves `''` behind a local value), undefined when it cannot
 * be told from what the app sent.
 */
export type Held = string | Likely | null | undefined;

/** A value given before a function of the app ran, which nearly never changes it, and may. */
export interface Likely {
  likely: string;
}

interface Values {
  /** What `current_setting` answers. */
  now: Held;
  /** What is left of it when the transaction is committed. */
  session: Held;
}

export interface Transaction {
  /** The value a ROLLBACK brings back. */
  start: Held;
  points: ReadonlyArray<Values & { name: string }>;
  /** A statement failed: the server refuses all but the end of it. */
  failed?: true;
  /** The one the server opens around a text of its own accord. */
  implicit?: true;
  /** Not known to be open. */
  maybe?: true;
  /** It may hold savepoints that `points` does not have. */
  older?: true;
}

/** A setting on one connection. Never changed in place: a failure goes back to an earlier one. */
export interface SettingState extends Values {
  tx: Transaction | undefined;
}

/**
 * The state of a new connection: null, or undefined when it may begin with a
 * value. No default, which would turn an unknown value into an empty one.
 */
export function newState(value: Held): SettingState {
  return { now: value, session: value, tx: undefined };
}

const LOST: SettingState = Object.freeze({
  now: undefined,
  session: undefined,
  tx: Object.freeze({ start: undefined, points: [], maybe: true, older: true }),
});

/** Nothing is known, not even whether a transaction is open. Always the same object. */
export function lostState(): SettingState {
  return LOST;
}

/** The text that is held, certain or not. */
export function textIn(held: Held): string | null | undefined {
  return typeof held === 'object' && held ? held.likely : held;
}

/** What is left of a value once code that nobody can read has run. An empty one may have been filled. */
export function doubted(held: Held): Held {
  const text = textIn(held);
  return typeof text === 'string' ? { likely: text } : undefined;
}

/** Two values of which one is held: known only when they are the same. */
export function merge(a: Held, b: Held): Held {
  if (a === b) return a;
  return textIn(a) === textIn(b) ? doubted(a) : undefined;
}
