import { afterAll, expect, it } from 'vitest';
import { defineDetector } from '../../packages/core/src/index.ts';
import { judge } from '../../packages/judge/src/index.ts';
import { startApp } from '../../packages/node/test/support/app.ts';

let calls = 0;
const app = await startApp(
  { mode: 'block' },
  { '/odd': (_req, res) => void res.end('odd') },
  {
    detectors: [
      defineDetector({
        id: 'app.odd',
        on: 'request',
        why: 'a sign that proves nothing alone',
        check: () => ({ reason: 'odd' }),
      }),
    ],
    reviewer: judge({
      wait: { routes: ['/odd'], timeoutMs: 5000 },
      ask: async () => {
        calls++;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return '{"verdict":"attack"}';
      },
    }),
  },
);
afterAll(() => app.server.close());

it('only reports the hold, once, and makes nobody wait until the rule is set to block', async () => {
  for (let i = 0; i < 12; i++) expect((await app.get('/odd')).status).toBe(200);
  await new Promise((resolve) => setTimeout(resolve, 100));
  for (let i = 0; i < 5; i++) expect((await app.get('/odd')).status).toBe(200);
  const holds = app.events.filter((e) => e.findings.some((f) => f.ruleId === 'judge.hold'));
  expect(holds).toHaveLength(1);
  expect(holds[0]).toMatchObject({
    type: 'flag',
    findings: [{ level: 'preview', action: 'flag', wouldBlock: false }],
  });
  expect(calls).toBe(1);
});
