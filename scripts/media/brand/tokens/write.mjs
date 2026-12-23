// The tokens as files: JSON for a script, custom properties for a page.
import { COLOURS, GRID, MOTION, SMALLEST, SPACE, STEPPED_EDGE, TYPE } from './data.mjs';

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** `brand/tokens.json`. */
export function tokensJson() {
  const colours = Object.fromEntries(
    Object.entries(COLOURS).map(([name, { hex, use }]) => [name, { hex, use }]),
  );
  const all = {
    colours,
    type: TYPE,
    grid: GRID,
    steppedEdge: STEPPED_EDGE,
    smallest: SMALLEST,
    space: SPACE,
    motion: MOTION,
  };
  // A list of numbers stays on one line, as the formatter of the repository wants it.
  const text = JSON.stringify(all, null, 2).replace(/\[[\s\d,.]+\]/g, (list) =>
    list.replace(/\s+/g, ' ').replace('[ ', '[').replace(' ]', ']'),
  );
  return `${text}\n`;
}

/** `brand/tokens.css`; every name starts with `--pengesa-` so it can go into any page. */
export function tokensCss() {
  const lines = [
    ...Object.entries(COLOURS).map(([name, c]) => [kebab(name), c.hex.toLowerCase(), c.use]),
    ...Object.entries(TYPE).map(([name, t]) => [`font-${name}`, `"${t.family}"`, t.use]),
    ...SPACE.map((px, i) => [`space-${i + 1}`, `${px}px`]),
    ...Object.entries(MOTION).map(([name, m]) => [`motion-${name}`, `${m.ms}ms ${m.curve}`, m.use]),
  ];
  const text = lines.map(
    ([name, value, use]) => `  --pengesa-${name}: ${value};${use ? ` /* ${use} */` : ''}`,
  );
  return `/* Written by \`pnpm media\` from scripts/media/brand/tokens/data.mjs. */\n:root {\n${text.join('\n')}\n}\n`;
}
