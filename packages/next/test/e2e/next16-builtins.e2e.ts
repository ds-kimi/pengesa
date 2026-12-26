import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BuiltApp, buildApp } from './support/app.ts';
import { type NextServer, startNext } from './support/server.ts';

// The builtin sinks in a real Next 16 production build, with the package
// installed from its tarball: a command, a file read and an outbound request
// made from a route handler that Next bundled. No database is involved.

let app: BuiltApp;
let server: NextServer;
let internalUrl: string;
const reached: string[] = [];
const internal = http.createServer((req, res) => {
  reached.push(req.url ?? '');
  res.end('INTERNAL');
});

const call = (sink: string, value: string) =>
  fetch(`${server.url}/api/builtins?sink=${sink}&v=${encodeURIComponent(value)}`);

// `cmd.exe` joins two commands with `&`, prints `;` as text and ends a line with CRLF.
const INJECTION = `x${process.platform === 'win32' ? '&' : ';'} echo INJECTED`;
const printed = async (value: string) => {
  const { out } = (await (await call('exec', value)).json()) as { out: string };
  return out.replaceAll('\r\n', '\n');
};

/** Median and 99th percentile, in milliseconds, of `count` sequential requests. */
async function timeRequests(url: string, count: number): Promise<{ p50: number; p99: number }> {
  const times: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    await (await fetch(url)).text();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return {
    p50: times[Math.floor(count / 2)] as number,
    p99: times[Math.floor(count * 0.99)] as number,
  };
}

beforeAll(async () => {
  await new Promise<void>((resolve) => internal.listen(0, '127.0.0.1', resolve));
  internalUrl = `http://127.0.0.1:${(internal.address() as AddressInfo).port}`;
  app = buildApp('next16');
});
afterAll(async () => {
  app?.remove();
  internal.closeAllConnections();
  await new Promise((resolve) => internal.close(resolve));
});

describe('builtin sinks in Next 16, block mode', () => {
  beforeAll(async () => {
    server = await startNext(app.dir, { FIXTURE_MODE: 'block' });
  });
  afterAll(() => server.stop());

  it('runs the three calls for ordinary values', async () => {
    expect(await printed('hello')).toBe('hello\n');
    expect(await (await call('read', 'notes.txt')).json()).toEqual({ out: 'notes\n' });
    expect(server.sinkEvents()).toEqual([]);
  });

  it('blocks a shell injection before the command runs', async () => {
    const res = await call('exec', INJECTION);
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('INJECTED');
  });

  it('blocks a path traversal before the file is read', async () => {
    const res = await call('read', '../package.json');
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('dependencies');
  });

  it('blocks a request to an internal address before it is sent', async () => {
    const res = await call('fetch', `${internalUrl}/admin`);
    expect(res.status).toBe(403);
    expect(reached).toEqual([]);
  });

  it('reported each block once, under its rule', () => {
    const rules = server
      .sinkEvents()
      .flatMap((event) =>
        (event.findings as Array<{ ruleId: string }>).map((finding) => finding.ruleId),
      );
    expect(rules).toEqual(['shell.sink', 'path.sink', 'ssrf.sink']);
  });

  it('named the line of the source that made each call, but not of a fetch that Next sends', () => {
    const file = 'app/api/builtins/route.ts';
    const source = readFileSync(join(app.dir, file), 'utf8').split('\n');
    const lineOf = (call: string) =>
      `${file}:${source.findIndex((line) => line.includes(call)) + 1}`;
    const lines = server
      .sinkEvents()
      .flatMap((event) => (event.findings as Array<{ at?: string }>).map(({ at }) => at));
    expect(lines).toEqual([lineOf('execSync(`'), lineOf('readFile(join'), undefined]);
  });
});

describe('builtin sinks in Next 16, monitor mode', () => {
  it('reports and lets the calls through', async () => {
    server = await startNext(app.dir, {});
    try {
      expect(await printed(INJECTION)).toBe('x\nINJECTED\n');
      expect((await call('read', '../package.json')).status).toBe(200);
      expect(await (await call('fetch', `${internalUrl}/admin`)).json()).toEqual({
        out: 'INTERNAL',
      });
      expect(server.sinkEvents()).toHaveLength(3);
    } finally {
      await server.stop();
    }
  });
});

describe('cost of the fs hook on a page render', () => {
  it('is printed, with and without the hook', async () => {
    const results: Record<string, { p50: number; p99: number }> = {};
    // Two alternating rounds, so a drift of the machine shows as a spread.
    for (const round of [1, 2]) {
      for (const fsHook of ['on', 'off']) {
        const run = await startNext(app.dir, { FIXTURE_FS: fsHook });
        try {
          await timeRequests(`${run.url}/render`, 300);
          results[`fs ${fsHook}, round ${round}`] = await timeRequests(`${run.url}/render`, 3000);
        } finally {
          await run.stop();
        }
      }
    }
    console.log(
      'GET /render (dynamic page, reads one file), ms:',
      JSON.stringify(results, null, 2),
    );
    expect(Object.keys(results)).toHaveLength(4);
  }, 300_000);
});
