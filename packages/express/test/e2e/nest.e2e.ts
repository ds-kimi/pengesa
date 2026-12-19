import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installWith, must, workspace } from '../../../cli/test/e2e/support/apps.ts';

// The NestJS example, copied out of the repository, installed with the
// packed package, built with its own `tsc` and started in block mode.

const example = join(import.meta.dirname, '..', '..', '..', '..', 'examples', 'nest');
const PORT = 44_000 + Math.floor(Math.random() * 1000);
const ATTACK = "x' OR '1'='1";
const space = workspace();
const app = join(space.dir, 'nest');
const url = `http://127.0.0.1:${PORT}/users`;
let server: ChildProcess | undefined;
let output = '';

async function waitFor(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out; app said:\n${output}`);
}

beforeAll(async () => {
  cpSync(example, app, { recursive: true, filter: (from) => !/node_modules|dist/.test(from) });
  installWith(app, space.tarball);
  must('npx', ['tsc', '-p', '.'], app);
  server = spawn('node', ['dist/main.js'], {
    cwd: app,
    env: { ...process.env, PORT: String(PORT), PENGESA_EXAMPLE_MODE: 'block' },
  });
  const keep = (chunk: Buffer) => {
    output += chunk.toString();
  };
  server.stdout?.on('data', keep);
  server.stderr?.on('data', keep);
  await waitFor(async () => (await fetch(`${url}?name=ann`)).ok);
});

afterAll(() => {
  server?.kill('SIGKILL');
  space.remove();
});

const post = (name: string) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });

describe('NestJS on the Express adapter', () => {
  it('serves benign input', async () => {
    expect(await (await fetch(`${url}?name=ann`)).json()).toEqual([{ name: 'ann' }]);
    expect(await (await post('bob')).json()).toEqual([{ name: 'bob' }]);
  });

  it('blocks an injection in the query string and in the body', async () => {
    expect((await fetch(`${url}?name=${encodeURIComponent(ATTACK)}`)).status).toBe(403);
    expect((await post(ATTACK)).status).toBe(403);
  });

  it('reports the blocks and does not log them as crashes', () => {
    expect(output.match(/"type":"block"/g)).toHaveLength(2);
    expect(output).not.toMatch(/ExceptionsHandler|Internal server error/);
  });
});
