import { detectSqlInjection } from '@pengesa/core';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { type RequestContext, runWithContext } from '../../src/context/context.ts';
import { compare } from '../../src/context/past/compare.ts';
import { guardJob, untrusted } from '../../src/index.ts';
import { jobContext } from '../../src/jobs/run/context.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';
import { ATTACK, BLOCK, post, users } from './support.ts';

// More values than are kept, where the request is not the body of a request:
// a message of a WebSocket, and a job started while one is served.

beforeEach(() => void vi.spyOn(performance, 'now').mockReturnValue(1));
afterEach(() => vi.restoreAllMocks());

const numbers = Array.from({ length: 2_100 }, (_, i) => i * 7);
const query = `SELECT name FROM users WHERE name = '${ATTACK}'`;

function messageContext(text: string): RequestContext {
  const body = { chunks: [], bytes: 0, truncated: false };
  const head = { method: 'GET', url: '/', headers: {} };
  return { head, res: undefined, body, messages: [text], ended: () => false };
}

const isFound = (context: RequestContext): boolean =>
  compare(context, { text: query, how: 'written' }, (all) => detectSqlInjection(query, all, {}))
    .found !== undefined;

const MESSAGES = [
  ['an event of Socket.IO', `42${JSON.stringify(['find', { pad: numbers, q: ATTACK }])}`],
  // Over 64 kB, or the message as a whole would be opened as one value that is JSON.
  ['JSON', JSON.stringify({ pad: numbers, long: 'x'.repeat(70_000), q: ATTACK })],
  ['packets', `${'3\u001e'.repeat(1_100)}42${JSON.stringify(['find', { q: ATTACK }])}`],
];

it.each(MESSAGES)('a WebSocket message is compared past the limit: %s', (_name, text) => {
  expect(isFound(messageContext(text))).toBe(true);
});

it.each(MESSAGES)('so is one that a job was started from: %s', (_name, text) => {
  const job = runWithContext(messageContext(text), () => jobContext('digest', () => false));
  expect(isFound(job)).toBe(true);
});

let app: TestApp;
const db = users();
const inJob = (run: (name: string) => unknown): Handler => {
  return async (req, res) => {
    const { name } = JSON.parse(await readBody(req)) as { name: string };
    await guardJob('digest', () => run(name))();
    res.end('ran');
  };
};
beforeAll(async () => {
  const rules = { ...BLOCK.rules, 'input.untracked': 'block' } as const;
  app = await startApp(
    { ...BLOCK, rules, body: { maxBytes: 2_000 } },
    {
      '/job': inJob((name) => db.find(name)),
      '/marked': async (_req, res) => {
        untrusted([ATTACK, ...Array.from({ length: 1_100 }, (_, i) => `row ${i}`)]);
        await guardJob('digest', () => db.find(ATTACK))();
        res.end('ran');
      },
      '/jobs': inJob((name) => guardJob('inner', () => db.find(name))()),
    },
  );
});
afterAll(() => app.server.close());

it('so does a job of a request that marked more than is kept', async () => {
  app.events.length = 0;
  db.ran.length = 0;
  await (await app.get('/marked')).text();
  expect(db.ran).toEqual([]);
  expect(app.events[0]?.findings[0]?.reason).toContain('one untrusted() call');
});

it.each(['/job', '/jobs'])('a job of a request that was cut says so: %s', async (path) => {
  app.events.length = 0;
  db.ran.length = 0;
  const body = JSON.stringify({ pad: 'x'.repeat(3_000), name: ATTACK });
  await (await post(`${app.server.url}${path}`, body)).text();
  expect(db.ran).toEqual([]);
  expect(app.events.map(({ findings }) => findings[0]?.ruleId)).toEqual(['input.untracked']);
  expect(app.events[0]?.findings[0]?.reason).toContain('option body.maxBytes');
});
