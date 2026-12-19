// Time from the first import of pengesa to the point where it protects: a
// fresh process per run, since a second import in one process is cached.
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const RUNS = 15;

/** What each start does after `await import(entry)`; `m` is the module. */
export const STARTS = {
  // `instrumentation.ts` on a Node server: every hook goes in.
  node: 'm.install({}, { log: false, status: false, sinks: [] });',
  // Middleware on Edge: build the guard, inspect the first request.
  edge: 'await m.pengesa({}, { sinks: [] }).inspect(new Request("https://a.test/p?q=1"));',
};

function once(entry, body) {
  const code = `const t = performance.now(); const m = await import(${JSON.stringify(pathToFileURL(entry).href)}); ${body} console.log(performance.now() - t);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8',
    // Away from this repository: its `node_modules` holds five database
    // drivers, and the automatic hook would load each to patch it. An
    // application pays that for the drivers it loads anyway.
    cwd: tmpdir(),
    env: { ...process.env, NODE_ENV: 'production' },
  });
  return Number(out.trim().split('\n').pop());
}

/** Median over fresh processes, in milliseconds. */
export function coldStart(entry, body) {
  const times = Array.from({ length: RUNS }, () => once(entry, body)).sort((a, b) => a - b);
  return times[Math.floor(RUNS / 2)];
}
