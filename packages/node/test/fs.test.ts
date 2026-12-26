import fs, { readFileSync as importedReadFileSync } from 'node:fs';
import { readFile as importedReadFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hookReport, isBlockedError } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-fs-'));
const pub = join(root, 'public');
const secret = join(root, 'secret.txt');
fs.mkdirSync(pub);
fs.writeFileSync(join(pub, 'notes.txt'), 'notes');
fs.writeFileSync(secret, 'SECRET');
fs.writeFileSync(join(pub, '.env'), 'KEY');
let app: TestApp;

const text =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    const out = await run(param(req.url, 'f'));
    res.end(String(out));
  };

const routes: Record<string, Handler> = {
  '/sync': text((f) => fs.readFileSync(join(pub, f))),
  '/promise': text((f) => fs.promises.readFile(join(pub, f))),
  '/imported': text((f) => importedReadFileSync(join(pub, f))),
  '/imported-promise': text((f) => importedReadFile(join(pub, f))),
  '/callback': text(
    (f) =>
      new Promise((resolve, reject) => {
        fs.readFile(join(pub, f), (error, data) => (error ? reject(error) : resolve(data)));
      }),
  ),
  '/stream': text(async (f) => {
    const chunks: Buffer[] = [];
    for await (const chunk of fs.createReadStream(join(pub, f))) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
  }),
  '/handle': text(async (f) => {
    const handle = await fs.promises.open(join(pub, f));
    try {
      return await handle.readFile();
    } finally {
      await handle.close();
    }
  }),
  '/param/': (req, res) => {
    const name = decodeURIComponent((req.url ?? '').slice('/param/'.length));
    res.end(fs.readFileSync(name));
  },
  '/api/': (req, res) => {
    const name = decodeURIComponent((req.url ?? '').slice('/api/v1/files/'.length));
    res.end(fs.readFileSync(join(pub, name)));
  },
  '/beside': text((f) => fs.readFileSync(new URL(`./public/${f}`, pathToFileURL(`${root}/`)))),
  '/beside-path': text((f) =>
    fs.readFileSync(fileURLToPath(new URL(`./public/${f}`, pathToFileURL(`${root}/`)))),
  ),
  '/based': text((f) => fs.readFileSync(new URL(f, pathToFileURL(`${pub}/`)))),
  '/absolute': text((f) => fs.readFileSync(f)),
  '/from-z': text((f) => fs.readFileSync(resolve('Z:\\public', f))),
  '/from-y': text((f) => fs.readFileSync(resolve('Y:\\public', f))),
  '/url': text((f) => fs.readFileSync(new URL(f))),
  '/write': text((f) => fs.writeFileSync(join(pub, f), 'written')),
  '/copy': text((f) => fs.copyFileSync(join(pub, 'notes.txt'), join(pub, f))),
  '/glob-sync': text((f) => fs.globSync(f, { cwd: pub }).join(',')),
  '/glob-cwd': text((f) => fs.globSync('*', { cwd: join(pub, f) }).join(',')),
  '/glob-promise': text(async (f) => {
    const found: string[] = [];
    for await (const entry of fs.promises.glob(f, { cwd: pub })) found.push(String(entry));
    return found.join(',');
  }),
  '/glob-callback': text(
    (f) =>
      new Promise((resolve, reject) => {
        fs.glob(f, { cwd: pub }, (error, found) =>
          error ? reject(error) : resolve(found.join(',')),
        );
      }),
  ),
  '/mkdtemp': text((f) => fs.mkdtempSync(join(pub, f)) && 'made'),
  '/readlink': text((f) => fs.readlinkSync(join(pub, f))),
  '/caught': text(async (f) => {
    const outcome = await fs.promises.readFile(join(pub, f)).catch((error: unknown) => error);
    return `blocked=${isBlockedError(outcome)}`;
  }),
};

beforeAll(async () => {
  app = await startApp({ mode: 'block', rules: { 'path.sink': 'block' } }, routes);
});
afterAll(async () => {
  await app.server.close();
  fs.rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  app.events.length = 0;
});

const get = (route: string, value: string) => app.get(`${route}?f=${encodeURIComponent(value)}`);
const READS = [
  '/sync',
  '/promise',
  '/imported',
  '/imported-promise',
  '/callback',
  '/stream',
  '/handle',
];

describe('fs: path traversal', () => {
  it.each(READS)('blocks %s before the file is read', async (route) => {
    const res = await get(route, '../secret.txt');
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('SECRET');
    expect(app.events).toHaveLength(1);
    expect(JSON.stringify(app.events[0])).toContain('path.sink');
  });

  it.each(['/beside', '/beside-path'])('blocks %s for what `new URL` reads', async (route) => {
    for (const value of ['../secret.txt#', '../secret.txt?x', '.\t./secret.txt'])
      expect((await get(route, value)).status, JSON.stringify(value)).toBe(403);
    expect(await (await get(route, 'notes.txt#x')).text()).toBe('notes');
  });

  it('blocks a `file:` value that climbs from the base of `new URL`', async () => {
    for (const value of ['file:../secret.txt', 'file:..\\secret.txt', '\x01../secret.txt'])
      expect((await get('/based', value)).status, JSON.stringify(value)).toBe(403);
    expect(await (await get('/based', 'file:notes.txt')).text()).toBe('notes');
  });

  it('blocks a climb with encoded slashes under a route that takes the rest', async () => {
    fs.mkdirSync(join(root, 'a/b/c'), { recursive: true });
    fs.writeFileSync(join(root, 'a/b/c/d.txt'), 'SECRET');
    expect((await app.get('/api/v1/files/..%2fa/b/c/d.txt')).status).toBe(403);
    expect(await (await app.get('/api/v1/files/notes.txt')).text()).toBe('notes');
  });

  it.skipIf(process.platform === 'win32')(
    'blocks a climb behind a name with backslashes',
    async () => {
      expect((await get('/sync', 'x\\x\\x/../../secret.txt')).status).toBe(403);
    },
  );

  it.each(READS)('reads through %s for a file name', async (route) => {
    const res = await get(route, 'notes.txt');
    expect(await res.text()).toBe('notes');
    expect(app.events).toEqual([]);
  });

  it('reads a path whose ".." stays inside the directory', async () => {
    expect(await (await get('/sync', 'sub/../notes.txt')).text()).toBe('notes');
    expect(app.events).toEqual([]);
  });

  it('blocks an absolute path and a file: URL taken from the request', async () => {
    expect((await get('/absolute', secret)).status).toBe(403);
    expect((await get('/url', `file://${secret}`)).status).toBe(403);
  });

  it.runIf(process.platform === 'win32')('blocks a drive without a slash after it', async () => {
    // From another drive, `resolve` finds it in the folder open on this one.
    const [drive, rest] = [secret.slice(0, 2), secret.slice(3)];
    process.env[`=${drive}`] = `${drive}\\`;
    const away = drive.toUpperCase() === 'Z:' ? 'y' : 'z';
    expect((await get(`/from-${away}`, `${drive}${rest}`)).status).toBe(403);
    const isOpen = process.cwd().slice(0, 2).toUpperCase() === drive.toUpperCase();
    const raw = isOpen ? relative(process.cwd(), secret) : rest;
    expect((await get('/absolute', `${drive}${raw}`)).status).toBe(403);
    expect(await (await get('/sync', '.env::$DATA')).text()).not.toContain('KEY');
  });

  it('blocks an absolute path in a route parameter, where the slashes were encoded', async () => {
    const res = await app.get(`/param/${encodeURIComponent(secret)}`);
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('SECRET');
  });

  it('blocks a write and a copy that would land outside', async () => {
    expect((await get('/write', '../written.txt')).status).toBe(403);
    expect((await get('/copy', '../copied.txt')).status).toBe(403);
    expect(fs.existsSync(join(root, 'written.txt'))).toBe(false);
    expect(fs.existsSync(join(root, 'copied.txt'))).toBe(false);
    expect((await get('/write', 'new.txt')).status).toBe(200);
    expect(fs.readFileSync(join(pub, 'new.txt'), 'utf8')).toBe('written');
  });

  it('rejects with an error the application can recognise', async () => {
    const res = await get('/caught', '../secret.txt');
    expect(res.status).toBe(403);
    expect(app.events).toHaveLength(1);
  });
});

const GLOBS = ['/glob-sync', '/glob-promise', '/glob-callback'];

describe('fs: glob, mkdtemp, readlink', () => {
  it.each(GLOBS)('prod-x-127: blocks %s with a climbing pattern', async (route) => {
    const res = await get(route, '../secret*');
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('secret');
  });

  it.each(GLOBS)('lists through %s for a plain pattern', async (route) => {
    expect(await (await get(route, 'notes*')).text()).toBe('notes.txt');
    expect(app.events).toEqual([]);
  });

  it('prod-x-128: blocks a glob whose cwd climbs', async () => {
    expect((await get('/glob-cwd', '../..')).status).toBe(403);
  });

  it('prod-x-129: blocks mkdtemp and readlink outside the directory', async () => {
    expect((await get('/mkdtemp', '../tmp-')).status).toBe(403);
    expect((await get('/readlink', '../link')).status).toBe(403);
    expect(fs.readdirSync(root).some((name) => name.startsWith('tmp-'))).toBe(false);
  });
});

describe('fs outside a request', () => {
  it('changes nothing', async () => {
    expect(fs.readFileSync(join(pub, '../secret.txt'), 'utf8')).toBe('SECRET');
    expect(await fs.promises.readFile(join(pub, '../secret.txt'), 'utf8')).toBe('SECRET');
    expect(app.events).toEqual([]);
  });

  it('is reported active, with no internal error', () => {
    expect(hookReport().hooks.find((h) => h.name === 'fs')?.status).toBe('active');
    expect(app.errors).toEqual([]);
  });
});
