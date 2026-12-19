import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { freePort, parseEvents, stopChild, waitUntilUp } from './process.mjs';

/**
 * Starts the built shop with `next start` on a free local port. `env` is laid
 * over a copy of this process's environment without `PENGESA_MODE` and
 * `DEMO_MODE`, so a value left in the shell cannot change a run.
 */
export async function startShop(dir, env) {
  const port = await freePort();
  const base = { ...process.env, NODE_ENV: 'production' };
  delete base.PENGESA_MODE;
  delete base.DEMO_MODE;
  let log = '';
  const bin = join(dir, 'node_modules', 'next', 'dist', 'bin', 'next');
  const child = spawn(process.execPath, [bin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: dir,
    env: { ...base, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  const url = `http://127.0.0.1:${port}`;
  await waitUntilUp(url, child, () => log);
  return { url, output: () => log, events: () => parseEvents(log), stop: () => stopChild(child) };
}
