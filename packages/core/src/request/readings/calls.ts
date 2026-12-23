/** Names times the places they may stand at. A page with a call for each row of a table sends hundreds. */
const MAX_CALLS = 1000;
/** Names with `trpc` in one address. */
const MAX_PLACES = 16;

const lastName = (part: string): string => part.slice(part.lastIndexOf('/') + 1);

/**
 * Where the names may start in `path`. tRPC splits all that follows its own
 * address, so `/api/trpc/x/y,auth.login` runs `auth.login`, and its Express
 * adapter all that follows the last slash. A place further up counts only
 * below a name with `trpc` in it: a call of the procedure `admin` is no
 * request for the page `/admin`.
 */
function placesOf(path: string): Set<number> {
  const places = new Set(
    [path.indexOf(','), path.length].map((at) => path.lastIndexOf('/', at) + 1),
  );
  let start = 0;
  for (const segment of path.split('/').slice(0, -1)) {
    start += segment.length + 1;
    if (/trpc/i.test(segment)) places.add(start);
  }
  return places;
}

/**
 * The calls in one reading of a batch, once for each place they may stand at,
 * or undefined when they are too many.
 */
export function callsIn(reading: string): string[][] | undefined {
  const path = reading.endsWith('/') ? reading.slice(0, -1) : reading;
  const parts = path.split(',');
  const places = placesOf(path);
  if (parts.length * places.size > MAX_CALLS) return undefined;
  // `x/auth.login` is `auth.login` where the last slash counts, and a name of its own elsewhere.
  const names = parts.map(lastName).filter(Boolean);
  return [...places].flatMap((place) => {
    const below = path.slice(0, place);
    const whole = path.slice(place).split(',').filter(Boolean);
    const lists = whole.some((name) => name.includes('/')) ? [names, whole] : [names];
    return lists.map((list) => list.map((name) => below + name));
  });
}

/**
 * What the Express adapter of tRPC 11 runs for one reading of an address that
 * is no batch: the last name, whatever stands in front of it. Undefined when
 * the places it may stand at are too many.
 */
export function lastCall(reading: string): string[] | undefined {
  const path = reading.endsWith('/') ? reading.slice(0, -1) : reading;
  const places = placesOf(path);
  if (places.size > MAX_PLACES) return undefined;
  const calls = [...places].map((place) => path.slice(0, place) + lastName(path));
  return calls.filter((call) => call !== path);
}
