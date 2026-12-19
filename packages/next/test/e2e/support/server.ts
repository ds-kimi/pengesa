import { type ChildProcess, spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:net';
import { join } from 'node:path';

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function waitForHttp(url: string, child: ChildProcess, output: () => string): Promise<void> {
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
  throw new Error(`server did not start:\n${output()}`);
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 2_000);
  await exited;
  clearTimeout(timer);
}

function parseEvents(log: string): Array<Record<string, unknown>> {
  return log
    .split('\n')
    .filter((line) => line.startsWith('{"pengesa":'))
    .map((line) => (JSON.parse(line) as { pengesa: Record<string, unknown> }).pengesa);
}

function fromSink(event: Record<string, unknown>): boolean {
  const findings = (event.findings ?? []) as Array<{ ruleId?: string }>;
  return findings.some((f) => f.ruleId?.endsWith('.sink') || f.ruleId === 'input.untracked');
}

export interface NextServer {
  url: string;
  /** Everything the server wrote to stdout and stderr so far. */
  output(): string;
  /** Security events the server logged, parsed. */
  events(): Array<Record<string, unknown>>;
  /**
   * Events raised at a sink, without the request layer's flags: the
   * injection rules flag suspicious values at dispatch, and a test that
   * counts what the sinks did should not count those.
   */
  sinkEvents(): Array<Record<string, unknown>>;
  stop(): Promise<void>;
}

/** Runs `next start` on the built app in `dir` with extra environment. */
export async function startNext(dir: string, env: Record<string, string>): Promise<NextServer> {
  const port = await freePort();
  let log = '';
  const bin = join(dir, 'node_modules', 'next', 'dist', 'bin', 'next');
  const child = spawn(process.execPath, [bin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: dir,
    env: { ...process.env, NODE_ENV: 'production', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (log += chunk.toString()));
  const url = `http://127.0.0.1:${port}`;
  await waitForHttp(url, child, () => log);
  const events = () => parseEvents(log);
  return {
    url,
    output: () => log,
    events,
    sinkEvents: () => events().filter(fromSink),
    stop: () => stopChild(child),
  };
}
