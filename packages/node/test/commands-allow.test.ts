import childProcess, { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guardJob, hookReport, isBlockedError } from '../src/index.ts';
import { seenPrograms } from '../src/sinks/shell/allowed.ts';
import { startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

// What exploits of a framework hole do next, with harmless commands: nothing
// of what they start is in the request, so `shell.sink` has nothing to find.
const dir = mkdtempSync(join(tmpdir(), 'pengesa-programs-'));
const marker = join(dir, 'ran').replaceAll('\\', '/');
const TOUCH = `echo x > ${marker}`;
const encoded = Buffer.from(TOUCH).toString('base64');
const module_ = join(dir, 'child.cjs');
writeFileSync(module_, `require('node:fs').writeFileSync(${JSON.stringify(marker)}, '')`);

const finished = (child: childProcess.ChildProcess) =>
  new Promise<void>((resolve, reject) => child.on('error', reject).on('close', () => resolve()));

const STARTS: Record<string, () => unknown> = {
  exec: () => finished(childProcess.exec(TOUCH)),
  execSync: () => childProcess.execSync(TOUCH),
  'execSync, imported': () => execSync(TOUCH),
  'execSync, decoded': () => childProcess.execSync(Buffer.from(encoded, 'base64').toString()),
  'execSync, decoded by the shell': () => childProcess.execSync(`echo ${encoded} | base64 -d | sh`),
  'execSync, substitution': () => childProcess.execSync(`true $(${TOUCH})`),
  'execSync, detached': () => childProcess.execSync(`(${TOUCH}) &`),
  'execSync, another shell': () => childProcess.execSync(TOUCH, { shell: '/bin/bash' }),
  execFile: () => finished(childProcess.execFile('touch', [marker])),
  execFileSync: () => childProcess.execFileSync('touch', [marker]),
  'execFileSync, a path': () => childProcess.execFileSync('/usr/bin/touch', [marker]),
  spawn: () => finished(childProcess.spawn('touch', [marker])),
  'spawn, shell': () => finished(childProcess.spawn(TOUCH, { shell: true })),
  'spawn, sh -c': () => finished(childProcess.spawn('sh', ['-c', TOUCH])),
  spawnSync: () => childProcess.spawnSync('touch', [marker]),
  'spawnSync, env sh -c': () => childProcess.spawnSync('env', ['sh', '-c', TOUCH]),
  fork: () => finished(childProcess.fork(module_)),
  'promisify(exec)': () => promisify(childProcess.exec)(TOUCH),
  'promisify(execFile)': () => promisify(childProcess.execFile)('touch', [marker]),
  getBuiltinModule: () => process.getBuiltinModule('node:child_process').execSync(TOUCH),
};

const run =
  (start: () => unknown): Handler =>
  async (_req, res) => {
    try {
      await start();
      res.end('ran');
    } catch (error) {
      res.end(isBlockedError(error) ? 'refused' : `failed ${error}`);
    }
  };

const routes = Object.fromEntries(
  Object.values(STARTS).map((start, i) => [`/${i}`, run(start)] as const),
);
const names = Object.keys(STARTS).map((name, i) => [name, `/${i}`] as const);
let app: TestApp;

beforeAll(async () => {
  app = await startApp(
    { commands: { allow: [] }, rules: { 'shell.deny': 'block' } },
    {
      ...routes,
      '/twice': async (_req, res) => {
        for (const _ of [1, 2])
          try {
            childProcess.execFileSync('touch', [marker]);
          } catch {}
        res.end();
      },
    },
  );
});
afterAll(() => {
  app?.server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  app.events.length = 0;
  rmSync(marker, { force: true });
});

describe.skipIf(process.platform === 'win32')('commands.allow, an empty list that blocks', () => {
  it.each(names)('refuses %s', async (_name, path) => {
    expect((await app.get(path)).status).toBe(403);
    expect(existsSync(marker)).toBe(false);
    expect(app.events).toMatchObject([
      { type: 'block', findings: [{ ruleId: 'shell.deny', level: 'preview' }] },
    ]);
  });

  it('refuses the same program again, and reports it once', async () => {
    expect((await app.get('/twice')).status).toBe(403);
    expect(existsSync(marker)).toBe(false);
    expect(app.events).toHaveLength(1);
  });

  it('refuses in a job, and nothing outside a request or a job', () => {
    const start = () => childProcess.execFileSync('touch', [marker]);
    expect(guardJob('thumbnails', start)).toThrow(/commands\.allow/);
    expect(existsSync(marker)).toBe(false);
    seenPrograms().clear();
    start();
    expect(existsSync(marker)).toBe(true);
    expect([...seenPrograms()]).toEqual([]);
    expect(app.errors).toEqual([]);
  });

  it('counts a refused call as seen by the hook', async () => {
    const calls = () => hookReport().hooks.find((h) => h.name === 'child_process')?.calls ?? 0;
    const before = calls();
    await app.get('/1');
    expect(calls()).toBe(before + 1);
  });
});
