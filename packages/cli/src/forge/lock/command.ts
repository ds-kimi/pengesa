import type { Io } from '../../output.ts';
import type { Signed } from '../map/build.ts';
import { plural } from '../map/output/words.ts';
import { COMMON, signaturesOf } from './compare/signatures.ts';
import { LOCK_FILE, type Lock, readLock, writeLock } from './lock.ts';
import { changedJson, changedText, unlockedText } from './print.ts';
import { changedWays } from './watched.ts';

/** Past this share of changed ways in, one look at the whole app is worth more than many small ones. */
const MANY = 1 / 3;

/** The reasons already given, for the ways in that are still what they were. */
function withReasons(ways: Lock['ways'], lock: Lock | undefined, changed: ReadonlySet<string>) {
  return Object.fromEntries(
    Object.entries(ways).map(([id, way]) => {
      const none = changed.has(id) ? undefined : lock?.ways[id]?.none;
      return [id, none === undefined ? way : { ...way, none }];
    }),
  );
}

/** `forge map --lock`. Says what it takes as answered, since nobody did. */
export async function takeAsBase(root: string, signed: readonly Signed[], io: Io): Promise<number> {
  const lock = readLock(root);
  const changes = lock ? (await changedWays(root, signed)).changes : [];
  const ways = signaturesOf(signed);
  writeLock(root, withReasons(ways, lock, new Set(changes.map(({ id }) => id))));
  io.out(`  ${plural(Object.keys(ways).length, 'way')} in written to ${LOCK_FILE}. Commit it.\n`);
  const open = changes.filter(({ detectors }) => !detectors.length);
  if (open.length)
    io.out(
      `  Taken as they are, without an answer:\n${open.map(({ id }) => `    ${id}\n`).join('')}`,
    );
  return 0;
}

/** `forge map --none <id> --reason <text>`. */
export function recordNone(
  root: string,
  signed: readonly Signed[],
  id: string,
  reason: string | undefined,
  io: Io,
): number {
  const text = reason?.replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('--none needs --reason with why no detector is needed');
  const lock = readLock(root);
  if (!lock) throw new Error(`no ${LOCK_FILE}. Run pengesa forge map --lock once.`);
  const ways = signaturesOf(signed);
  const way = Object.hasOwn(ways, id) ? ways[id] : undefined;
  if (!way)
    throw new Error(
      `no way in named ${JSON.stringify(id)} that needs an answer. Names are as pengesa forge map --changed prints them.`,
    );
  // What is shared now may not be in the lock, which would ask about it again.
  const shared = new Set(id === COMMON ? [] : lock.ways[COMMON]?.calls);
  const made = signed.flatMap(({ way: { id: own }, signature }) => (own === id ? signature : []));
  const calls = [...new Set([...way.calls, ...made])].filter((call) => !shared.has(call)).sort();
  writeLock(root, { ...lock.ways, [id]: { ...way, calls, none: text } });
  io.out(`  ${id}: no detector needed, ${JSON.stringify(text)}\n  Written to ${LOCK_FILE}\n`);
  return 0;
}

/** `forge map --changed`. Lists only; `forge check --changed` is what fails. */
export async function showChanged(
  root: string,
  signed: readonly Signed[],
  json: boolean,
  io: Io,
): Promise<number> {
  const { changes, locked, unlocked } = await changedWays(root, signed);
  const many = changes.length > Math.max(3, locked * MANY);
  if (json) {
    const found = { schema: 1, changes: changedJson(changes), many, unlocked };
    io.out(`${JSON.stringify(found, null, 2)}\n`);
    return 0;
  }
  io.out(changedText(changes));
  io.out(unlockedText(unlocked));
  if (many)
    io.out('\n  More than a third of the app changed: worth a new look at the whole of it.\n');
  return 0;
}
