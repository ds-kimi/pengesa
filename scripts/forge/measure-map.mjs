// node scripts/forge/measure-map.mjs <app folder>
//
// Compares `pengesa forge map` with what a real parser finds in the same app:
// routes, dangerous calls, and every path from one to the other. What is
// left over is printed, to be read and classified by hand.
import { resolve } from 'node:path';
import { buildMap } from '../../packages/cli/src/forge/map/build.ts';
import { keyOf } from './key.mjs';
import { readApp } from './parse.mjs';
import { checkPaths } from './paths.mjs';

const root = resolve(process.argv[2] ?? '.');
const started = performance.now();
const { ways, read } = buildMap(root, 'app');
const took = Math.round(performance.now() - started);

const files = readApp(root);
const { routes, calls } = keyOf(files);
const mine = new Set(
  ways
    .filter(({ kind }) => kind === 'route')
    .map(({ method, file, path }) => `${method} ${/route\.[jt]sx?$/.test(file) ? file : path}`),
);
const reached = new Set(
  ways.flatMap((way) => way.calls.map(({ file, line }) => `${file}:${line}`)),
);
const print = (title, lines) => {
  if (lines.length) console.log(`${title}\n${lines.map((line) => `  ${line}`).join('\n')}`);
};

console.log(`${read.files} files, ${read.lines} lines, map in ${took} ms`);
console.log(`routes: ${routes.size} in the code, ${mine.size} on the map`);
print(
  'missed:',
  [...routes].filter((route) => !mine.has(route)),
);
print(
  'not in the code:',
  [...mine].filter((route) => !routes.has(route)),
);
const left = [...calls].filter(([at]) => !reached.has(at));
console.log(`calls: ${calls.size} in the code, ${calls.size - left.length} reached`);
print(
  'not reached:',
  left.map(([at, name]) => `${at} ${name}`),
);
const { total, failed } = checkPaths(files, ways);
const wrong = [...failed.values()].reduce((sum, count) => sum + count, 0);
console.log(`paths: ${total} on the map, ${total - wrong} confirmed`);
print(
  'not confirmed:',
  [...failed].map(([step, count]) => `${count} × ${step}`),
);
