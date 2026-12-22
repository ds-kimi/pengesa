// node tests/forge/score.ts <shop|clinic> <folder of a built copy> [detector ids...]
//
// Attacks a running copy of a test app on localhost with every built-in rule
// and the detectors named in block mode, and prints what still works.
import { resolve } from 'node:path';
import { allBlocking, startApp } from './support/run.ts';
import { type Line, score } from './support/score.ts';

const [name, folder, ...detectors] = process.argv.slice(2);
if ((name !== 'shop' && name !== 'clinic') || !folder) {
  console.error('usage: node tests/forge/score.ts <shop|clinic> <built app> [detector ids...]');
  process.exit(2);
}

const app =
  name === 'shop'
    ? (await import('./holes/shop/index.ts')).shop
    : (await import('./holes/clinic/index.ts')).clinic;
const running = await startApp(name, resolve(folder), allBlocking(detectors));
const { normal, holes } = await score(app, running).finally(() => running.stop());

const print = (lines: Line[], yes: string, no: string) => {
  for (const { of, worked, rules } of lines)
    console.log(`  ${worked ? yes : no}  ${of}${rules.length ? `  [${rules.join(', ')}]` : ''}`);
};
console.log('normal use');
print(normal, 'served ', 'BROKEN ');
console.log('attacks');
print(holes, 'WORKED ', 'stopped');
const stopped = holes.filter(({ worked }) => !worked).length;
const served = normal.filter(({ worked }) => worked).length;
console.log(
  `${stopped} of ${holes.length} attacks stopped, ${served} of ${normal.length} visits served`,
);
