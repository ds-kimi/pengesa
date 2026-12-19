import { NORMAL } from './normal.mjs';
import { ATTACKS } from './run.mjs';

export const MODES = [
  { name: 'off', env: { PENGESA_MODE: 'off' } },
  { name: 'monitor', env: { DEMO_MODE: 'monitor' } },
  { name: 'block', env: { DEMO_MODE: 'block' } },
];

const EXPECTED = {
  off: { exploited: true, detected: false, blocked: false },
  monitor: { exploited: true, detected: true, blocked: false },
  block: { exploited: false, detected: true, blocked: true },
};

/** The words for one cell, and whether the result is the expected one. */
function cell(result, mode) {
  const words = [result.exploited ? 'exploited' : 'safe'];
  if (result.detected) words.push('detected');
  if (result.blocked) words.push('blocked');
  const want = EXPECTED[mode];
  const ok = Object.keys(want).every((key) => want[key] === result[key]);
  return { text: `${ok ? '' : '!! '}${words.join(', ')}`, ok };
}

const WIDTH = [40, 22, 22, 22];
const line = (cells) =>
  cells
    .map((text, i) => text.padEnd(WIDTH[i]))
    .join('')
    .trimEnd();

/**
 * Prints one row per attack and one for normal traffic, a column per mode.
 * Returns false when any result differs from the expected one, marked `!!`.
 */
export function printTable(results) {
  let ok = true;
  console.log(line(['', ...MODES.map((mode) => `pengesa ${mode.name}`)]));
  ATTACKS.forEach((attack, row) => {
    const cells = MODES.map((mode) => cell(results[mode.name].attacks[row], mode.name));
    ok &&= cells.every((c) => c.ok);
    console.log(line([attack.name, ...cells.map((c) => c.text)]));
  });
  const normal = MODES.map(({ name }) => results[name].normal);
  const normalOk = normal.every((n) => n.ok === NORMAL.length && n.events === 0);
  const words = normal.map((n) => `${n.ok}/${NORMAL.length} ok, ${n.events} events`);
  console.log(line([`${normalOk ? '' : '!! '}Normal traffic`, ...words]));
  return ok && normalOk;
}
