import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { guard, guardJob } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';
import { ATTACK, BLOCK, post, type Users, users } from './support.ts';

// 1,000 numbers in front of the payload hid it from every sink: the values
// past those kept were compared with nothing, and `input.untracked` said so.

let app: TestApp;
let db: Users;
const reached: string[] = [];
const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-padded-'));
const inner = http.createServer((_req, res) => res.end('INTERNAL'));
const people = guard(new Database(':memory:'));

/** The value called `name`, whatever the body is. */
function nameIn(body: string): string {
  if (body.startsWith('{')) return (JSON.parse(body) as { name: string }).name;
  if (body.startsWith('<')) return /<name>(.*)<\/name>/.exec(body)?.[1] ?? '';
  if (body.startsWith('--')) return /name="name"\r\n\r\n(.*)\r\n/.exec(body)?.[1] ?? '';
  return new URLSearchParams(body).get('name') ?? '';
}

const route =
  (run: (name: string, body: string) => unknown): Handler =>
  async (req, res) => {
    const body = await readBody(req);
    await run(nameIn(body), body);
    reached.push(req.url ?? '');
    res.end('ran');
  };

beforeAll(async () => {
  fs.mkdirSync(join(root, 'public'));
  fs.writeFileSync(join(root, 'keys.json'), 'SECRET');
  people.exec('CREATE TABLE people (id INTEGER, name TEXT, note TEXT)');
  await new Promise<void>((resolve) => inner.listen(0, '127.0.0.1', resolve));
  db = users();
  const rules = { ...BLOCK.rules, 'code.sink': 'block' } as const;
  app = await startApp(
    { ...BLOCK, rules },
    {
      '/sql': route((name) => db.find(name)),
      '/job': route((name) => guardJob('digest', () => db.find(name))()),
      '/shell': route((name) => spawnSync(`echo ${name}`, { shell: true })),
      '/file': route((name) => fs.readFileSync(join(root, 'public', name))),
      '/file-late': route((name) => {
        fs.readdirSync(join(root, 'public'));
        let now = 1;
        vi.spyOn(performance, 'now').mockImplementation(() => (now += 5));
        const read = () => fs.readFileSync(join(root, 'public', name));
        read();
        holdClock();
        read();
      }),
      '/code': route((name) => vm.runInNewContext(`"${name}"`)),
      '/fetch': route((name) => fetch(name)),
      '/twenty': route(() => Array.from({ length: 20 }, (_, i) => db.byId(String(i)))),
      '/import': route((_name, body) => {
        const { rows } = JSON.parse(body) as {
          rows: Array<{ id: number; name: string; note: string }>;
        };
        const one = people.prepare('INSERT INTO people VALUES (?, ?, ?)');
        for (const row of rows.slice(0, 50)) one.run(row.id, row.name, row.note);
        const marks = rows.map(() => '(?, ?, ?)').join(', ');
        const all = rows.flatMap((row) => [row.id, row.name, row.note]);
        people.prepare(`INSERT INTO people (id, name, note) VALUES ${marks}`).run(...all);
      }),
    },
  );
});
afterAll(async () => {
  await app.server.close();
  inner.close();
  fs.rmSync(root, { recursive: true });
});

// The time a request may take is a limit of its own, below: a busy machine must not reach it here.
const holdClock = () => vi.spyOn(performance, 'now').mockReturnValue(1);
beforeEach(() => {
  app.events.length = 0;
  reached.length = 0;
  holdClock();
});
afterEach(() => vi.restoreAllMocks());

const rules = () => app.events.flatMap(({ findings }) => findings.map(({ ruleId }) => ruleId));
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };
const numbers = (count: number) => Array.from({ length: count }, (_, i) => i * 7);
const padded = (name: string, count = 1_000) => JSON.stringify({ pad: numbers(count), name });

it.each([1_000, 10_000, 90_000])('refuses a query with a value after %i others', async (count) => {
  const res = await post(`${app.server.url}/sql`, padded(ATTACK, count));
  expect(res.status).toBe(403);
  expect(rules()).toEqual(['sqli.sink']);
  expect(app.events[0]?.findings[0]).toMatchObject({ source: 'body', key: 'name' });
});

const form = `${numbers(2_000)
  .map((n) => `a${n}=${n}`)
  .join('&')}&name=${encodeURIComponent(ATTACK)}`;
const part = (name: string, value: string) =>
  `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
const parts = `${numbers(2_000)
  .map((n) => part(`a${n}`, `${n}`))
  .join('')}${part('name', ATTACK)}--b--`;
const xml = `<r>${numbers(2_000)
  .map((n) => `<n>${n}</n>`)
  .join('')}<name>${ATTACK}</name></r>`;
it.each([
  ['a form', form, FORM],
  ['multipart', parts, { 'content-type': 'multipart/form-data; boundary=b' }],
  ['XML', xml, { 'content-type': 'application/xml' }],
  ['JSON without a type', padded(ATTACK), { 'content-type': 'text/plain' }],
])('reads %s past the limit', async (_name, body, headers) => {
  expect((await post(`${app.server.url}/sql`, body, headers)).status).toBe(403);
  expect(rules()).toEqual(['sqli.sink']);
});

it.each([
  ['/job', () => ATTACK, 'sqli.sink'],
  ['/shell', () => 'a; touch x', 'shell.sink'],
  ['/file', () => '../keys.json', 'path.sink'],
  ['/code', () => '"+process+"', 'code.sink'],
  ['/fetch', () => `http://127.0.0.1:${(inner.address() as AddressInfo).port}/`, 'ssrf.sink'],
])('looks past the limit for every sink: %s', async (path, value, rule) => {
  await (await post(`${app.server.url}${path}`, padded(value()))).text();
  expect(reached).toEqual([]);
  expect(rules()).toEqual([rule]);
});

it('does not take a path for checked when time ran out', async () => {
  await (await post(`${app.server.url}/file-late`, padded('../keys.json'))).text();
  expect(reached).toEqual([]);
  expect(rules()).toEqual(['path.sink']);
});

it('says nothing about an import of 5,000 rows', async () => {
  const note = `it's 50% off; "tea" & cake -- C:\\new`;
  const rows = numbers(5_000).map((id) => ({ id, name: `Ann O'Neil ${id}`, note }));
  const res = await post(`${app.server.url}/import`, JSON.stringify({ rows }));
  expect(await res.text()).toBe('ran');
  expect(rules()).toEqual([]);
});

it('gives up when time is up, lets the queries run and reports it once', async () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 5));
  const res = await post(`${app.server.url}/twenty`, padded(ATTACK, 50_000));
  expect(await res.text()).toBe('ran');
  expect(rules()).toEqual(['input.untracked']);
  expect(app.events[0]?.findings[0]?.reason).toContain('in the time there is');
});
