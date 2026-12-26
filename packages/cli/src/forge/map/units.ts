import type { App } from './modules/load.ts';
import type { Source } from './read/lex/tokens.ts';
import type { MapWay, WorkUnit } from './types.ts';

/** What an agent reads in one go, with room left to think. */
const MAX_LINES = 1500;
const MAX_WAYS = 15;
/** A file behind this share of the ways in is described once, not in every unit. */
const SHARED = 0.25;
const MIN_SHARED_WAYS = 8;

/** The files most ways in go through: the database client, the session, the request parser. */
export function sharedFiles(ways: readonly MapWay[]): string[] {
  const uses = new Map<string, number>();
  for (const { files } of ways) {
    for (const file of files) uses.set(file, (uses.get(file) ?? 0) + 1);
  }
  const enough = Math.max(MIN_SHARED_WAYS, ways.length * SHARED);
  return [...uses]
    .filter(([, count]) => count >= enough)
    .map(([file]) => file)
    .sort();
}

const counted = new WeakMap<Source, number>();

/** The lines of a file, counted once: it is asked for again for every way in that goes through it. */
export function linesOf(source: Source): number {
  const known = counted.get(source);
  if (known !== undefined) return known;
  let lines = 1;
  for (let at = source.text.indexOf('\n'); at >= 0; at = source.text.indexOf('\n', at + 1)) lines++;
  counted.set(source, lines);
  return lines;
}

function sizeOf(app: App, files: Iterable<string>): { lines: number; tokens: number } {
  let lines = 0;
  let chars = 0;
  for (const file of files) {
    const source = app.modules.get(file)?.source;
    lines += source ? linesOf(source) : 1;
    chars += source?.text.length ?? 0;
  }
  return { lines, tokens: Math.ceil(chars / 4) };
}

/**
 * Cuts the ways that reach something into units to hand out. Ways next to
 * each other in the app stay together, since they share files and rules.
 */
export function unitsOf(app: App, ways: readonly MapWay[], shared: readonly string[]): WorkUnit[] {
  const units: WorkUnit[] = [];
  const order = ways
    .filter(({ calls, kind }) => calls.length || kind === 'action')
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  let held: MapWay[] = [];
  let files = new Set<string>();
  const close = () => {
    if (!held.length) return;
    const list = [...files].sort();
    const id = `unit-${units.length + 1}`;
    units.push({ id, ways: held.map((way) => way.id), files: list, ...sizeOf(app, list) });
    held = [];
    files = new Set();
  };
  for (const way of order) {
    const own = [way.file, ...way.files.filter((file) => !shared.includes(file))];
    const together = new Set([...files, ...own]);
    if (held.length >= MAX_WAYS || sizeOf(app, together).lines > MAX_LINES) close();
    for (const file of own) files.add(file);
    held.push(way);
  }
  close();
  return units;
}
