import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkReviewer, defineDetector } from '../../packages/core/src/index.ts';
import { judge } from '../../packages/judge/src/index.ts';
import { currentContext } from '../../packages/node/src/index.ts';
import { startApp, type TestApp } from '../../packages/node/test/support/app.ts';

// The judge in a real server, with a model that answers what the test says.

const note = join(tmpdir(), `pengesa-judge-${process.pid}.txt`);
writeFileSync(note, 'x');
const clock = { now: 1_000_000 };
let verdict = 'attack';
let delay = 0;
let calls = 0;
let seenContext: unknown = 'not asked';
let app: TestApp;

const from = (ip: string, path: string, method = 'GET') =>
  fetch(`${app.server.url}${path}`, { method, headers: { 'x-forwarded-for': ip } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const rulesSeen = () => app.events.flatMap((event) => event.findings.map((f) => f.ruleId));

beforeAll(async () => {
  app = await startApp(
    { mode: 'block', trustProxy: 1, rules: { 'judge.hold': 'block' } },
    {
      '/': (_req, res) => void res.end('home'),
      '/odd': (_req, res) => void res.end('odd'),
      '/transfer': (_req, res) => void res.end('sent'),
    },
    {
      now: () => clock.now,
      detectors: [
        defineDetector({
          id: 'app.odd',
          on: 'request',
          why: 'a sign that proves nothing alone',
          check: ({ request }) => {
            const odd = request.path === '/odd' || request.query.odd !== undefined;
            return odd ? { reason: 'odd', unsure: true } : undefined;
          },
        }),
        defineDetector({
          id: 'app.files',
          on: 'file',
          jobs: true,
          why: 'the note is read by nobody',
          check: ({ call }) => (call.path === note ? { reason: 'note read' } : undefined),
        }),
      ],
      reviewer: judge({
        hold: '10m',
        budget: { perMinute: 1000 },
        wait: { routes: ['POST /transfer', '/transfer'], timeoutMs: 100 },
        ask: async () => {
          calls++;
          seenContext = currentContext();
          readFileSync(note);
          await new Promise((resolve) => setTimeout(resolve, delay));
          return JSON.stringify({ verdict });
        },
      }),
    },
  );
});

afterAll(() => app?.server.close());
beforeEach(() => {
  verdict = 'attack';
  delay = 0;
  calls = 0;
  app.events.length = 0;
  app.errors.length = 0;
});

describe('judge.hold', () => {
  it('makes no call for requests nobody reported', async () => {
    for (let i = 0; i < 20; i++) expect((await from('203.0.113.1', '/')).status).toBe(200);
    await from('203.0.113.1', '/transfer');
    await settle();
    expect(calls).toBe(0);
    expect(app.events).toEqual([]);
  });

  it('refuses the client after the verdict, nobody else, and lets it back in later', async () => {
    for (let i = 0; i < 3; i++) expect((await from('203.0.113.2', '/odd')).status).toBe(200);
    await settle();
    expect(calls).toBe(1);
    expect(rulesSeen()).toEqual(['app.odd', 'app.odd', 'app.odd', 'judge.hold']);
    expect((await from('203.0.113.2', '/')).status).toBe(403);
    expect((await from('203.0.113.3', '/')).status).toBe(200);
    expect(app.events.at(-1)).toMatchObject({
      type: 'block',
      findings: [{ ruleId: 'judge.hold' }],
    });
    clock.now += 10 * 60_000 + 1;
    expect((await from('203.0.113.2', '/')).status).toBe(200);
  });

  it('asks outside the request, and its own calls are not seen by the detectors', async () => {
    for (let i = 0; i < 3; i++) await from('203.0.113.4', '/odd');
    await settle();
    expect(seenContext).toBeUndefined();
    expect(rulesSeen()).not.toContain('app.files');
    expect(app.errors).toEqual([]);
  });

  it('holds nobody on a verdict of normal', async () => {
    verdict = 'normal';
    for (let i = 0; i < 3; i++) await from('203.0.113.5', '/odd');
    await settle();
    expect(calls).toBe(1);
    expect((await from('203.0.113.5', '/')).status).toBe(200);
  });
});

describe('wait', () => {
  it('refuses a reported request on a named route once the verdict is in', async () => {
    const res = await from('203.0.113.6', '/transfer?odd=1');
    expect(res.status).toBe(403);
    expect(calls).toBe(1);
  });

  it('lets it through when the verdict is another one, or comes too late', async () => {
    verdict = 'unsure';
    expect(await (await from('203.0.113.7', '/transfer?odd=1')).text()).toBe('sent');
    verdict = 'attack';
    delay = 300;
    const start = performance.now();
    expect((await from('203.0.113.8', '/transfer?odd=1')).status).toBe(200);
    expect(performance.now() - start).toBeLessThan(280);
  });
});

it('checks the reviewer at start-up', () => {
  expect(checkReviewer(judge)).toEqual([expect.stringMatching(/must come from judge/)]);
  const wait = { routes: ['transfer'], timeoutMs: 0 };
  expect(checkReviewer({ start() {}, observe() {}, wait })).toEqual([
    'reviewer.decide must be a function',
    expect.stringMatching(/timeoutMs/),
    expect.stringMatching(/route "transfer"/),
  ]);
});
