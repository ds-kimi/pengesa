import childProcess, { exec as importedExec } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hookReport, isBlockedError } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const dir = mkdtempSync(join(tmpdir(), 'pengesa-shell-'));
// Forward slashes: a POSIX shell reads `\` as an escape, and Windows takes `/` too.
const marker = join(dir, 'pwned').replaceAll('\\', '/');
const INJECT = `x; touch ${marker}`;
// The check reads POSIX `sh` syntax (docs/limits.md), so the commands run in
// `sh` everywhere: on Windows Node would start `cmd.exe`, and Git's `sh` is on
// the runner's PATH.
const SH: { shell?: string } = process.platform === 'win32' ? { shell: 'sh' } : {};
let app: TestApp;

const text =
  (run: (value: string) => string | Promise<string>): Handler =>
  async (req, res) => {
    res.end(await run(param(req.url, 'v')));
  };

const routes: Record<string, Handler> = {
  '/exec': text(
    (v) =>
      new Promise((resolve, reject) => {
        childProcess.exec(`echo ${v}`, SH, (error, stdout) =>
          error ? reject(error) : resolve(stdout),
        );
      }),
  ),
  '/imported': text(
    (v) =>
      new Promise((resolve, reject) => {
        importedExec(`echo ${v}`, SH, (error, stdout) => (error ? reject(error) : resolve(stdout)));
      }),
  ),
  '/promisified': text(async (v) => (await promisify(childProcess.exec)(`echo ${v}`, SH)).stdout),
  '/execSync': text((v) => childProcess.execSync(`echo ${v}`, SH).toString()),
  '/quoted': text((v) =>
    childProcess.execSync(`echo '${v.replaceAll("'", "'\\''")}'`, SH).toString(),
  ),
  '/spawn-shell': text((v) =>
    childProcess.spawnSync('echo', [v], { shell: SH.shell ?? true }).stdout.toString(),
  ),
  '/sh-c': text((v) => childProcess.spawnSync('sh', ['-c', `echo ${v}`]).stdout.toString()),
  '/argv': text((v) => childProcess.execFileSync('echo', ['listing', v]).toString()),
  '/argv-end': text((v) => childProcess.execFileSync('echo', ['--', v]).toString()),
  '/files': (req, res) => {
    const names = new URL(req.url ?? '/', 'http://x').searchParams.getAll('v');
    res.end(childProcess.execFileSync('echo', names));
  },
  '/caught': text((v) => {
    try {
      return childProcess.execSync(`echo ${v}`, SH).toString();
    } catch (error) {
      return `caught blocked=${isBlockedError(error)}`;
    }
  }),
};

beforeAll(async () => {
  app = await startApp({ mode: 'block', rules: { 'shell.sink': 'block' } }, routes);
});
afterAll(async () => {
  await app.server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  app.events.length = 0;
  rmSync(marker, { force: true });
});

const attack = (route: string, value = INJECT) =>
  app.get(`${route}?v=${encodeURIComponent(value)}`);

describe('child_process: shell injection', () => {
  it.each(['/exec', '/imported', '/promisified', '/execSync', '/spawn-shell', '/sh-c'])(
    'blocks %s before the command runs',
    async (route) => {
      const res = await attack(route);
      expect(res.status).toBe(403);
      expect(existsSync(marker)).toBe(false);
      expect(app.events).toHaveLength(1);
      expect(app.events[0]).toMatchObject({ type: 'block' });
      expect(JSON.stringify(app.events[0])).toContain('shell.sink');
    },
  );

  it.each(['/exec', '/imported', '/promisified', '/execSync', '/spawn-shell', '/sh-c'])(
    'runs %s for a plain value',
    async (route) => {
      const res = await attack(route, 'hello');
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('hello\n');
      expect(app.events).toEqual([]);
    },
  );

  it('lets a value through when the application quoted it', async () => {
    const res = await attack('/quoted');
    expect(await res.text()).toBe(`${INJECT}\n`);
    expect(existsSync(marker)).toBe(false);
    expect(app.events).toEqual([]);
  });

  it('answers 403 even when the application catches the error', async () => {
    const res = await attack('/caught');
    expect(res.status).toBe(403);
    expect(existsSync(marker)).toBe(false);
  });
});

describe('child_process: argument injection', () => {
  it('blocks a value the program would read as an option', async () => {
    const res = await attack('/argv', '--version');
    expect(res.status).toBe(403);
    expect(JSON.stringify(app.events[0])).toContain('argument injection');
  });

  it('blocks an option sent next to words that look like a shell being started', async () => {
    expect((await app.get('/files?v=sh&v=-c&v=x&v=--version')).status).toBe(403);
  });

  it('runs for an ordinary argument, a negative number, and after "--"', async () => {
    expect(await (await attack('/argv', 'notes')).text()).toBe('listing notes\n');
    expect(await (await attack('/argv', '-5')).text()).toBe('listing -5\n');
    expect((await attack('/argv-end', '--version')).status).toBe(200);
    expect(app.events).toEqual([]);
  });
});

describe('child_process outside a request', () => {
  it('changes nothing', () => {
    expect(childProcess.execSync(`echo ${INJECT}`, SH).toString()).toBe('x\n');
    expect(existsSync(marker)).toBe(true);
    expect(app.events).toEqual([]);
  });

  it('is reported active once a call went through', () => {
    const hook = hookReport().hooks.find((h) => h.name === 'child_process');
    expect(hook?.status).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
