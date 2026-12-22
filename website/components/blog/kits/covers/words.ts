/** The size of a cover. A phone shows its left part. */
export const WIDE = 1440;
export const HIGH = 200;

export interface Placed {
  key: string;
  x: number;
  width: number;
  letters: number;
  /** The one word that is drawn otherwise: the longest. */
  odd: boolean;
}

/** The words of a title one after the other, again and again until `width` is full. */
export function placeWords(title: string, letter: number, gap: number, width = WIDE): Placed[] {
  const words = title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const longest = words.reduce((one, other) => (other.length > one.length ? other : one), 'a');
  const placed: Placed[] = [];
  let x = gap;
  for (let at = 0; x < width; at++) {
    const letters = (words[at % words.length] ?? longest).length;
    const odd = at === words.indexOf(longest);
    placed.push({ key: `${x}`, x, width: letters * letter, letters, odd });
    x += letters * letter + gap;
  }
  return placed;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The outline of the mark, for a box of any size: its corners are cut in steps, `most` at most. */
export function stepped({ x, y, width, height }: Box, step: number, most = 9): string {
  const room = Math.floor((Math.min(width, height) - step) / 2 / step);
  const count = Math.max(1, Math.min(room, most));
  const cut = count * step;
  const across = width - 2 * cut;
  const down = height - 2 * cut;
  return [
    `M${x + cut} ${y}h${across}`,
    `v${step}h${step}`.repeat(count),
    `v${down}`,
    `h${-step}v${step}`.repeat(count),
    `h${-across}`,
    `v${-step}h${-step}`.repeat(count),
    `v${-down}`,
    `h${step}v${-step}`.repeat(count),
    'Z',
  ].join('');
}
