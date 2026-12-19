import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installWith, must, run, sources, workspace } from './support/apps.ts';

// A plain Express app: `init` writes the preload file, the app is started
// with it as `init` says, and `doctor` then reads what the running app saw.

const SERVER = `const express = require('express');
const app = express();
app.get('/', (req, res) => res.send('hello'));
app.listen(Number(process.env.PORT), '127.0.0.1');
`;

const PORT = 43_000 + Math.floor(Math.random() * 1000);
const space = workspace();
const app = join(space.dir, 'express-app');
let server: ChildProcess | undefined;
let initOutput = '';

async function waitFor(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('timed out');
}

beforeAll(async () => {
  mkdirSync(app);
  const manifest = { name: 'express-app', type: 'commonjs', scripts: { start: 'node server.js' } };
  writeFileSync(join(app, 'package.json'), JSON.stringify(manifest));
  writeFileSync(join(app, 'server.js'), SERVER);
  installWith(app, space.tarball, { express: '5.3.0' });
  initOutput = must('npx', ['pengesa', 'init'], app);
  const { NODE_ENV: _testRunner, ...env } = process.env;
  server = spawn('node', ['--import', './pengesa.mjs', 'server.js'], {
    cwd: app,
    env: { ...env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  await waitFor(async () => (await fetch(`http://127.0.0.1:${PORT}/`)).ok);
  await fetch(`http://127.0.0.1:${PORT}/?q=1`, { headers: { 'x-forwarded-for': '203.0.113.7' } });
  // The status file is refreshed every two seconds.
  await new Promise((resolve) => setTimeout(resolve, 2500));
});

afterAll(() => {
  server?.kill('SIGKILL');
  space.remove();
});

describe('pengesa init, doctor and replay on an Express app', () => {
  it('writes the preload file and the start script to use', () => {
    expect(sources(app)['pengesa.mjs']).toContain("install({ mode: 'monitor' });");
    expect(initOutput).toContain('"start": "node --import ./pengesa.mjs server.js"');
  });

  it('doctor sees the hooks of the running app', () => {
    const { status, output } = run('npx', ['pengesa', 'doctor'], app);
    expect(output).toContain('ok    express 5.3.0');
    expect(output).toMatch(/ok {4}http\.dispatch: active \(\d+ calls seen\)/);
    expect(output).toContain('note  child_process: installed, not yet seen');
    expect(output).toContain('requests came with X-Forwarded-For but trustProxy is off');
    expect(status).toBe(1);
  });

  it('replay uses the config of the running app', () => {
    const cases = [{ id: 'q', request: { url: "/?q=' OR 1=1--" } }];
    writeFileSync(join(app, 'cases.json'), JSON.stringify(cases));
    const output = must('npx', ['pengesa', 'replay', 'cases.json'], app);
    expect(output).toContain('config from the running app');
  });
});
