// Run in a child process, away from the test runner's own file reads: counts
// the calls the `fs` hook sees while the status writer rewrites its file.
import { readFileSync } from 'node:fs';
import { hookReport, install } from '../../src/index.ts';

const file = process.argv[2] as string;
install({}, { log: false, status: file, hooks: { dispatch: false } });
const fsCalls = () => hookReport().hooks.find((hook) => hook.name === 'fs')?.calls ?? 0;
const before = fsCalls();
const shared = (globalThis as Record<symbol, { counters: Map<string, number> }>)[
  Symbol.for('pengesa')
];
shared?.counters.set('request.seen', 7);
setTimeout(() => {
  const after = fsCalls();
  process.stdout.write(
    JSON.stringify({ before, after, seen: JSON.parse(readFileSync(file, 'utf8')).requests.seen }),
  );
}, 2500);
