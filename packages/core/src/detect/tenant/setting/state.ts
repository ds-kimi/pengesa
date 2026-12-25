import {
  doubted,
  type Held,
  lostState,
  merge,
  type SettingState,
  type Transaction,
} from './held.ts';

/** What one statement does to the setting, or to the transaction around it. */
export type Change =
  | { kind: 'begin' | 'lost' }
  /** A function of the app ran, that may have set anything. */
  | { kind: 'called' }
  | { kind: 'commit' | 'rollback'; chain: boolean }
  | { kind: 'savepoint' | 'release' | 'back'; name: string }
  /**
   * `local` is undefined when the text does not tell, `maybe` when it may not run,
   * `all` for RESET ALL.
   */
  | { kind: 'set'; value: Held; local: boolean | undefined; maybe: boolean; all?: true };

type SetChange = Extract<Change, { kind: 'set' }>;
type PointChange = Extract<Change, { name: string }>;

function set(state: SettingState, { value, local, maybe, all }: SetChange): SettingState {
  if (state.tx?.failed) return state;
  // Not sure to be in a transaction, not sure that a local value is taken.
  const unsure = maybe || (local !== false && state.tx?.maybe === true);
  const now = unsure ? merge(value, state.now) : value;
  if (local === true) return { ...state, now };
  // RESET ALL skips a setting at its default, also when that hides a value COMMIT brings back.
  const isSure = state.now === null || typeof state.now === 'string';
  const skips = all && (state.now === value || !isSure);
  const session = maybe || skips || local === undefined ? merge(value, state.session) : value;
  return { ...state, now, session };
}

function end(state: SettingState, change: { kind: string; chain: boolean }): SettingState {
  const { tx, session } = state;
  if (!tx) return state;
  const back = tx.maybe ? merge(tx.start, session) : tx.start;
  const kept = change.kind === 'commit' && !tx.failed ? session : back;
  const next = change.chain ? { start: kept, points: [] } : undefined;
  return { now: kept, session: kept, tx: next };
}

function point(state: SettingState, { kind, name }: PointChange): SettingState {
  const { tx, now, session } = state;
  if (!tx) return state;
  if (kind === 'savepoint') {
    if (tx.failed) return state;
    return { ...state, tx: { ...tx, points: [...tx.points, { name, now, session }] } };
  }
  const at = tx.points.findLastIndex((one) => one.name === name);
  const found = tx.points[at];
  // One that was made before the state was lost: it goes back to what nobody knows.
  if (!found) return tx.older ? lostState() : state;
  if (kind === 'release')
    return tx.failed ? state : { ...state, tx: { ...tx, points: tx.points.slice(0, at) } };
  const { failed: _, ...open } = tx;
  const points = tx.points.slice(0, at + 1);
  return { now: found.now, session: found.session, tx: { ...open, points } };
}

function begin(state: SettingState): SettingState {
  const { tx, session } = state;
  if (!tx) return { ...state, tx: { start: session, points: [] } };
  if (tx.failed) return state;
  const { implicit: _i, maybe, ...open } = tx;
  const start = maybe ? merge(tx.start, session) : tx.start;
  return { ...state, tx: { ...open, start } satisfies Transaction };
}

/** The state after a change the server took. */
export function apply(state: SettingState, change: Change): SettingState {
  switch (change.kind) {
    case 'begin':
      return begin(state);
    case 'lost':
      return lostState();
    case 'called':
      if (state.tx?.failed) return state;
      return { ...state, now: doubted(state.now), session: doubted(state.session) };
    case 'commit':
    case 'rollback':
      return end(state, change);
    case 'set':
      return set(state, change);
    default:
      return point(state, change);
  }
}
