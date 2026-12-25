import { type Held, lostState, merge, type SettingState } from './held.ts';
import type { Statement } from './read/statements.ts';
import { apply, type Change } from './state.ts';

export interface Ran {
  /** What the setting holds while each statement runs. */
  during: Held[];
  after: SettingState;
}

/** A text sent on its own runs in a transaction, which a BEGIN in it makes a lasting one. */
function opened(state: SettingState): SettingState {
  if (state.tx) return state;
  return { ...state, tx: { start: state.session, points: [], implicit: true } };
}

/**
 * Runs the statements of one text, one after the other. A statement that
 * changes the setting and reads a table has no order between the two: its
 * value is known only when the change makes no difference.
 */
export function run(state: SettingState, statements: readonly Statement[]): Ran {
  const during: Held[] = [];
  let after = state;
  for (const { changes } of statements) {
    const before = opened(after);
    after = changes.reduce(apply, before);
    during.push(changes.length ? merge(before.now, after.now) : before.now);
  }
  if (after.tx?.implicit) after = apply(after, { kind: 'commit', chain: false });
  // With no transaction open, what was local to this text is gone.
  if (after.tx?.maybe) after = { ...after, now: merge(after.now, after.session) };
  return { during, after };
}

const isControl = ({ kind }: Change) => kind !== 'set' && kind !== 'called';

/**
 * The state after a text the server refused. Of several statements, those
 * before the bad one may have ended a transaction or opened one: then nothing
 * is known any more.
 */
export function fail(state: SettingState, statements: readonly Statement[]): SettingState {
  const control = statements.flatMap(({ changes }) => changes.filter(isControl));
  if ((control.length && statements.length > 1) || state.tx?.maybe) return lostState();
  if (!state.tx || (state.tx.failed && !control.length)) return state;
  // A COMMIT that fails, on a deferred constraint, has rolled back.
  if (control[0]?.kind === 'commit') return apply(state, { kind: 'rollback', chain: false });
  return { ...state, tx: { ...state.tx, failed: true } };
}
