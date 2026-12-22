import type { Signed } from '../../map/build.ts';
import type { MapWay } from '../../map/types.ts';
import type { LockedWay } from '../lock.ts';

/** The entry for the calls that many ways in have in common. */
export const COMMON = 'shared code';
/** Reached by this share of the ways in, a call is asked about once and not for each of them. */
const SHARE = 0.25;
const MIN_WAYS = 8;

/**
 * True for a way in that somebody has to answer for: it may reach a
 * dangerous call, or a client uses it to change something. A page that only
 * shows text would be a question with no use.
 */
export function counts({ calls, kind, method, answeredBy }: MapWay): boolean {
  const reads = method === undefined || /^(GET|HEAD|OPTIONS)$/.test(method);
  return calls.length > 0 || ((kind === 'action' || !reads) && !answeredBy);
}

/** The calls most ways in go through, like the query behind the session. */
function commonIn(lists: ReadonlyArray<ReadonlySet<string>>): Set<string> {
  const uses = new Map<string, number>();
  for (const list of lists) for (const call of list) uses.set(call, (uses.get(call) ?? 0) + 1);
  const enough = Math.max(MIN_WAYS, lists.length * SHARE);
  return new Set([...uses].filter(([, n]) => n >= enough).map(([call]) => call));
}

/** What the lock keeps of every way in that counts, by id. Two with one id are one. */
export function signaturesOf(signed: readonly Signed[]): Record<string, LockedWay> {
  const found = new Map<string, { calls: Set<string>; checks: Set<string> }>();
  for (const { way, signature } of signed) {
    if (!counts(way)) continue;
    const { calls, checks } = found.get(way.id) ?? { calls: new Set(), checks: new Set() };
    for (const call of signature) calls.add(call);
    for (const check of way.checks) checks.add(check);
    found.set(way.id, { calls, checks });
  }
  const common = commonIn([...found.values()].map(({ calls }) => calls));
  const entries = [...found].map(([id, { calls, checks }]): [string, LockedWay] => {
    const own = [...calls].filter((call) => !common.has(call));
    return [id, { calls: own.sort(), checks: [...checks].sort() }];
  });
  if (common.size) entries.push([COMMON, { calls: [...common].sort(), checks: [] }]);
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : Number(a > b))));
}
