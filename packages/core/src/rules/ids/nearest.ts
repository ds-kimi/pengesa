/** Letters to add, drop or change to turn `a` into `b`. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(change, (row[j] as number) + 1, (next[j - 1] as number) + 1));
    }
    row = next;
  }
  return row[b.length] as number;
}

/** The id that was probably meant, or undefined when none is close. */
export function nearest(id: string, ids: Iterable<string>): string | undefined {
  // Longer than any id: nothing is close, and the comparison is not free.
  if (id.length > 64) return undefined;
  let best: string | undefined;
  let least = 4;
  for (const known of ids) {
    const far = distance(id.toLowerCase(), known);
    if (far < least) [best, least] = [known, far];
  }
  return best;
}
