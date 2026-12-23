import childProcess from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seenPrograms } from '../src/sinks/shell/allowed.ts';
import { startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const module_ = join(import.meta.dirname, 'support', 'app.ts');
const quiet = { stdio: 'ignore' } as const;

const LISTED: Record<string, () => unknown> = {
  '/name': () => childProcess.execFileSync('echo', ['a']),
  '/path': () => childProcess.execFileSync('/bin/cat', ['/dev/null']),
  '/line': () => childProcess.execSync('echo a 2>&1 | true'),
  '/usual-shell': () => childProcess.execSync('echo a', { shell: '/bin/bash' }),
  '/fork': () => childProcess.fork('-e', { ...quiet, execArgv: ['--version'] }).kill(),
  // `fork` reads an empty path as none.
  '/fork-empty': () =>
    childProcess.fork('-e', { ...quiet, execPath: '', execArgv: ['--version'] }).kill(),
};
const OUTSIDE: Record<string, [string, () => unknown]> = {
  '/other': ['id', () => childProcess.execSync('echo a; id')],
  '/path-of-a-name': ['/bin/echo', () => childProcess.execFileSync('/bin/echo', ['a'])],
  '/name-of-a-path': ['cat', () => childProcess.execFileSync('cat', ['/dev/null'])],
  '/odd-shell': [
    '/bin/../bin/sh',
    () => childProcess.execSync('echo a', { shell: '/bin/../bin/sh' }),
  ],
  '/fork-of-another': [
    '/bin/echo',
    () =>
      childProcess.fork(module_, {
        ...quiet,
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        execPath: '/bin/echo',
      }),
  ],
  '/unread': ['cannot be read whole', () => childProcess.execSync('echo $(true)')],
};

const serve =
  (start: () => unknown): Handler =>
  (_req, res) => {
    start();
    res.end('ran');
  };
let app: TestApp;

beforeAll(async () => {
  app = await startApp(
    { mode: 'block', commands: { allow: ['echo', '/bin/cat', 'true', 'node'] } },
    Object.fromEntries([
      ...Object.entries(LISTED).map(([path, start]) => [path, serve(start)]),
      ...Object.entries(OUTSIDE).map(([path, [, start]]) => [path, serve(start)]),
    ]),
  );
});
afterAll(() => app?.server.close());
beforeEach(() => {
  app.events.length = 0;
});

// The rule is `preview`: `mode: 'block'` alone reports, and the program starts.
describe.skipIf(process.platform === 'win32')('commands.allow, a list that reports', () => {
  it.each(Object.keys(LISTED))('says nothing of a listed program (%s)', async (path) => {
    expect(await (await app.get(path)).text()).toBe('ran');
    expect(app.events).toEqual([]);
  });

  it.each(Object.entries(OUTSIDE))('reports %s and lets it start', async (path, [named]) => {
    expect(await (await app.get(path)).text()).toBe('ran');
    expect(app.events).toMatchObject([{ type: 'flag', findings: [{ ruleId: 'shell.deny' }] }]);
    expect(app.events[0]?.findings[0]?.reason).toContain(named);
  });

  it('keeps the programs it saw for doctor', () => {
    expect([...seenPrograms()]).toEqual(expect.arrayContaining(['echo', '/bin/cat', 'id', 'node']));
    expect(app.errors).toEqual([]);
  });
});
