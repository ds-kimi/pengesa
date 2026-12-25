/**
 * What the setting holds: a text, null when it holds nothing (never set, or
 * empty: Postgres leaves `''` behind a local value), undefined when it cannot
 * be told from what the app sent.
 */
export type Held = string | null | undefined;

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

/** Nothing is known, not even whether a transaction is open. */
export function lostState(): SettingState {
  const tx: Transaction = { start: undefined, points: [], maybe: true, older: true };
  return { now: undefined, session: undefined, tx };
}

/** Two values of which one is held: known only when they are the same. */
export function merge(a: Held, b: Held): Held {
  return a === b ? a : undefined;
}
