import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installWith, must, workspace } from '../../../cli/test/e2e/support/apps.ts';

// Each recipe on the generic Fetch entry, copied out of the repository,
// installed with the packed package, built with its own tooling, started
// in block mode and sent one probe.

const examples = join(import.meta.dirname, '..', '..', '..', '..', 'examples');
const space = workspace();

interface Recipe {
  name: string;
  start: string[];
}

const recipes: Recipe[] = [
  { name: 'sveltekit', start: ['node', 'build'] },
  // The binary itself, not `npx`: killing npx would leave the server running.
  {
    name: 'react-router',
    start: ['node', 'node_modules/@react-router/serve/bin.cjs', './build/server/index.js'],
  },
  { name: 'nuxt', start: ['node', '.output/server/index.mjs'] },
  { name: 'astro', start: ['node', 'dist/server/entry.mjs'] },
];

async function waitFor(url: string, output: () => string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out; app said:\n${output()}`);
}

afterAll(() => space.remove());

describe.each(recipes)('the $name recipe', ({ name, start }) => {
  const app = join(space.dir, name);
  const port = 45_000 + Math.floor(Math.random() * 1000);
  const url = `http://127.0.0.1:${port}`;
  let server: ChildProcess | undefined;
  let output = '';

  beforeAll(async () => {
    cpSync(join(examples, name), app, {
      recursive: true,
      filter: (from) => !/node_modules|[/\\](build|dist|\.output|\.svelte-kit|\.nuxt)$/.test(from),
    });
    installWith(app, space.tarball);
    must('npm', ['run', 'build'], app);
    const [bin, ...args] = start as [string, ...string[]];
    server = spawn(bin, args, {
      cwd: app,
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PENGESA_EXAMPLE_MODE: 'block' },
    });
    const keep = (chunk: Buffer) => {
      output += chunk.toString();
    };
    server.stdout?.on('data', keep);
    server.stderr?.on('data', keep);
    await waitFor(url, () => output);
  });

  afterAll(() => {
    server?.kill('SIGKILL');
  });

  it('serves a page', async () => {
    expect((await fetch(url)).status).toBe(200);
  });

  it('answers a scanner probe with a 403 and reports the block', async () => {
    expect((await fetch(`${url}/.env`)).status).toBe(403);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(output).toMatch(/"type":"block".*"ruleId":"probe\.dotenv"/);
  });

  // h3 hands a body out once, and the guard reads it before the route does.
  it.runIf(name === 'nuxt')('leaves the body to the route behind it', async () => {
    const init = { method: 'POST', body: '{"a":1}', signal: AbortSignal.timeout(5_000) };
    const res = await fetch(`${url}/api/echo`, {
      ...init,
      headers: { 'content-type': 'application/json' },
    });
    expect(await res.json()).toEqual({ a: 1 });
  });
});
