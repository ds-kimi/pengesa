import { escapedTail, segmentsOf } from '../segments.ts';

// `path.join(base, value, 'file')` applies the climb and then adds the
// application's own names, so what the climb left is no longer at the end.
// Up to two such names (a folder and a file) are looked through; more would
// let a short tail match a directory far up the path by chance.
const MAX_SUFFIX = 2;

// A value made only of `..` leaves nothing to find in the path. One level
// is too common as a stray query value (`?q=..`) to block on its own.
const MIN_PURE_CLIMB = 2;

/**
 * True when `segment` is `name`, or `name` with something the application
 * put after it: `join(base, value + '.json')`, `value + '-small.png'`.
 */
function isNamed(segment: string | undefined, name: string): boolean {
  if (segment === name) return true;
  return segment?.startsWith(name) === true && '._-'.includes(segment[name.length] as string);
}

/** True when `tail` sits on segment boundaries with at most MAX_SUFFIX segments after it. */
function holdsTail(segments: readonly string[], tail: readonly string[]): boolean {
  const last = segments.length - tail.length;
  for (let offset = Math.max(0, last - MAX_SUFFIX); offset <= last; offset++) {
    // Only the last name of the path can have been given an ending.
    const end = offset === last ? tail.length - 1 : -1;
    const holds = (name: string, i: number) =>
      i === end ? isNamed(segments[offset + i], name) : segments[offset + i] === name;
    if (tail.every(holds)) return true;
  }
  return false;
}

/**
 * A value of two or more `..` and nothing else, with a path that holds no
 * `..`: `join` or `resolve` applied the climb, so the call went where the
 * value moved it.
 */
function pureClimb(segments: readonly string[], value: string): boolean {
  const steps = segmentsOf(value).filter((segment) => segment !== '' && segment !== '.');
  if (steps.length < MIN_PURE_CLIMB || steps.some((segment) => segment !== '..')) return false;
  return !segments.includes('..');
}

/**
 * A value that climbs out of its directory, found in the path either as it
 * was sent or after `path.join` or `path.resolve` applied its `..`: the
 * path then no longer holds the value, but it holds what the climb left,
 * possibly followed by a name the application added.
 */
export function climbs(path: string, value: string): string | undefined {
  const tail = escapedTail(value);
  if (!tail) return undefined;
  if (path.includes(value)) return 'value holds ".." segments that leave its directory';
  const segments = segmentsOf(path).filter((segment) => segment !== '');
  if (tail.length) {
    return holdsTail(segments, tail)
      ? 'path is where the ".." segments of a value lead'
      : undefined;
  }
  return pureClimb(segments, value)
    ? 'path was moved up by a value made of ".." segments'
    : undefined;
}
