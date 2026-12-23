/** Names times the places they may stand at. A page with a call for each row of a table sends hundreds. */
const MAX_CALLS = 1000;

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
  // `x/auth.login` is `auth.login` where the last slash counts.
  const names = parts.map((part) => part.slice(part.lastIndexOf('/') + 1)).filter(Boolean);
  return [...places].map((place) => names.map((name) => path.slice(0, place) + name));
}
