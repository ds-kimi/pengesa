// Chooses at most 256 colours for an image that is flat but for its edges.

/** How far a colour may move, per channel, before an image is kept in full colour. */
const FARTHEST = 20;

const far = (a, b) =>
  Math.max(
    Math.abs((a >>> 24) - (b >>> 24)),
    Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
    Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
    Math.abs((a & 255) - (b & 255)),
  );

/** Colours as RGBA in one number, the most frequent first. */
function count(pixels) {
  const seen = new Map();
  // Flat images are long runs of one colour: a run is counted at once.
  for (let from = 0, to = 0; from < pixels.length; from = to) {
    while (to < pixels.length && pixels[to] === pixels[from]) to++;
    seen.set(pixels[from], (seen.get(pixels[from]) ?? 0) + to - from);
  }
  return [...seen].sort((a, b) => b[1] - a[1]).map(([colour]) => colour);
}

function pick(colours, distance) {
  const chosen = [];
  for (const colour of colours) {
    if (chosen.some((other) => far(colour, other) <= distance)) continue;
    if (chosen.length === 256) return undefined;
    chosen.push(colour);
  }
  return chosen;
}

/**
 * `{ colours, index }`, where `index` gives the place of a colour in
 * `colours`; nothing when 256 are not enough. The grounds of an image are its
 * most frequent colours, so they are chosen first and never move.
 */
export function palette(pixels) {
  const all = count(pixels);
  if (all.length > 60000) return undefined;
  for (let distance = 0; distance <= FARTHEST; distance += 2) {
    const colours = pick(all, distance);
    if (!colours) continue;
    const nearest = (colour) => {
      const exact = colours.indexOf(colour);
      if (exact >= 0) return exact;
      const steps = colours.map((other) => far(colour, other));
      return steps.indexOf(Math.min(...steps));
    };
    return { colours, index: new Map(all.map((colour) => [colour, nearest(colour)])) };
  }
  return undefined;
}
