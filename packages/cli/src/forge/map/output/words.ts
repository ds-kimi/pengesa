import type { CallKind } from '../calls/tables.ts';
import type { ForgeMap, MapWay } from '../types.ts';

export function plural(n: number, word: string): string {
  return `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
}

/** `demand (38 ways in), access.staff (none)`: the checks the app named, and what goes through them. */
export function namedText(named: NonNullable<ForgeMap['named']>): string {
  return named
    .map(({ name, ways, proxy }) => {
      const through = [...(ways ? [`${plural(ways, 'way')} in`] : []), ...(proxy ? ['proxy'] : [])];
      return `${name} (${through.join(', ') || 'none'})`;
    })
    .join(', ');
}

/** The kinds of call as the map names them, the most dangerous first. */
export const CALLS: Readonly<Record<CallKind, string>> = {
  code: 'runs code',
  shell: 'commands',
  sql: 'SQL',
  mongo: 'MongoDB',
  file: 'files',
  outbound: 'other servers',
};
const KINDS = Object.keys(CALLS) as CallKind[];

/** `SQL (3), files`: the kinds of call a way in may reach. */
export function told({ calls }: MapWay): string {
  return KINDS.flatMap((kind) => {
    const n = calls.filter((call) => call.kind === kind).length;
    return n ? [n > 1 ? `${CALLS[kind]} (${n})` : CALLS[kind]] : [];
  }).join(', ');
}

/** The more a call can do, the higher; a text built from values above all. */
function weight({ calls, kind }: MapWay): number {
  const worst = calls.map(
    (call) => (call.built ? 10 : 0) + KINDS.length - KINDS.indexOf(call.kind),
  );
  // A page takes less from the client than a route or an action does.
  return Math.max(0, ...worst) - (kind === 'page' ? 5 : 0);
}

/**
 * The ways in that may reach a dangerous call while no call on the way has
 * a name that speaks of the caller, or that the app named as a check. Public routes are among them, rightly:
 * which ones are meant to be public is for the reader to say.
 */
export function byInterest(ways: readonly MapWay[]): MapWay[] {
  return ways
    .filter(({ calls, checks, kind }) => kind !== 'job' && calls.length && !checks.length)
    .sort((a, b) => weight(b) - weight(a));
}
