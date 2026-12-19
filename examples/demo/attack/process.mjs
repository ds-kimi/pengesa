// The child process side of a run: a free port, waiting for the server,
// reading its events and stopping it.
import { createServer } from 'node:net';

export async function freePort() {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

export async function waitUntilUp(url, child, output) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (child.exitCode !== null) break;
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  child.kill('SIGKILL');
  throw new Error(`the shop did not start:\n${output()}`);
}

/** Security events are the lines the stdout sink writes, `{"pengesa": ...}`. */
export function parseEvents(log) {
  return log
    .split('\n')
    .filter((line) => line.startsWith('{"pengesa":'))
    .map((line) => JSON.parse(line).pengesa);
}

export async function stopChild(child) {
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 2_000);
  await exited;
  clearTimeout(timer);
}
