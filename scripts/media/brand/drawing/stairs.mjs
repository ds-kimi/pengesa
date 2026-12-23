// The stepped edge of the mark, as path data. Everything in the kit that has
// a shape is one of these: no curve, but for the arch of a gate.

const n = (value) => Number(value.toFixed(2));

/**
 * A box whose four corners are cut in `steps` stairs of `step` units. With as
 * many stairs as half the height holds, it is the lozenge of the mark.
 */
export function stepped(x, y, width, height, step, steps = 2) {
  const cut = step * steps;
  const s = n(step);
  return [
    `M${n(x + cut)} ${n(y)}H${n(x + width - cut)}`,
    `v${s}h${s}`.repeat(steps),
    `V${n(y + height - cut)}`,
    `h${-s}v${s}`.repeat(steps),
    `H${n(x + cut)}`,
    `v${-s}h${-s}`.repeat(steps),
    `V${n(y + cut)}`,
    `h${s}v${-s}`.repeat(steps),
    'z',
  ].join('');
}

/** A lozenge around a middle, `size` stairs from its middle row to its top, made longer by `body`. */
export function lozenge(cx, cy, step, size, body = 0) {
  const width = step * (2 * size + 1) + body;
  const height = step * (2 * size + 1);
  return stepped(cx - width / 2, cy - height / 2, width, height, step, size);
}

/** An arched door standing on `foot`. */
export function arch(cx, foot, width, height) {
  const r = n(width / 2);
  return `M${n(cx - width / 2)} ${n(foot)}V${n(foot - height + width / 2)}a${r} ${r} 0 0 1 ${n(width)} 0V${n(foot)}z`;
}

/** Path data as an element. */
export const path = (fill, d, rest = '') => `<path fill="${fill}"${rest} d="${d}"/>`;
