import type { LockedWay } from '../lock.ts';

/** `sql db.query 1f2e3d4c5b6a` without its digest, and `findInvoice()` for a call that leads to one. */
export function nameOf(call: string): string {
  const name = call.slice(0, call.lastIndexOf(' '));
  return name.startsWith('uses ') ? `${name.slice(5)}()` : name;
}

function without(list: readonly string[], other: ReadonlySet<string>): string[] {
  return list.filter((item) => !other.has(item));
}

/** The checks that fewer of the `ways` ways in with one id make than before. One that is gone itself lost nothing. */
function checksGone(before: LockedWay, now: LockedWay, ways: number): string[] {
  const times = ({ checks }: LockedWay, name: string) => checks.filter((it) => it === name).length;
  return [...new Set(before.checks)].filter(
    (name) => times(now, name) < Math.min(times(before, name), ways),
  );
}

/** What is new in `now`. `known` holds the calls the lock has for it, here or in the shared code. */
export function difference(
  before: LockedWay,
  now: LockedWay,
  known: ReadonlySet<string>,
  ways: number,
): string[] {
  const added = new Set(without(now.calls, known).map(nameOf));
  const gone = new Set(without(before.calls, new Set(now.calls)).map(nameOf));
  return [
    ...[...added].map((name) => `${gone.has(name) ? 'given something else' : 'new call'}: ${name}`),
    ...checksGone(before, now, ways).map((name) => `check gone: ${name}`),
  ];
}
