import type { IncomingMessage } from 'node:http';
import { describe, expect, test } from 'vitest';
import { install, runWithContext } from '../src/index.ts';
import { createContext } from '../src/internal.ts';
import { checkPrograms } from '../src/sinks/shell/allowed.ts';
import { execPrograms, spawnPrograms } from '../src/sinks/shell/programs.ts';

// What `commands.allow` adds to each program the app starts: reading which
// programs a call names, noting them for doctor and comparing them with the
// list. Starting one takes a millisecond or more.
const allow = [...Array.from({ length: 18 }, (_, i) => `tool-${i}`), 'ffmpeg', 'tee'];
install(
  { mode: 'block', commands: { allow } },
  { sinks: [], log: false, status: false, hooks: { dispatch: false } },
);

const request = {
  method: 'GET',
  url: '/convert?id=42',
  headers: { host: 'shop.test' },
  rawHeaders: [],
  socket: { remoteAddress: '203.0.113.7' },
} as unknown as IncomingMessage;
const context = createContext(request);

const RUNNER = process.env.CI ? 3 : 1;
const START_BUDGET_MS = 0.02 * RUNNER;
const LINE = 'ffmpeg -i "in put.mp4" -vf scale=640:-1 -y out.webm 2>&1 | tee log.txt';

describe('commands.allow', () => {
  test('a listed program costs next to nothing next to its start', async ({ bench }) => {
    const inRequest = (run: () => unknown) => () => runWithContext(context, run);
    const result = await bench.compare(
      bench(
        'a list of arguments',
        inRequest(() => checkPrograms(() => spawnPrograms(['ffmpeg', ['-i', 'a', 'b']]))),
      ),
      bench(
        'a line for a shell',
        inRequest(() => checkPrograms(() => execPrograms([LINE]))),
      ),
    );
    expect(result.get('a list of arguments').latency.mean).toBeLessThan(START_BUDGET_MS);
    expect(result.get('a line for a shell').latency.mean).toBeLessThan(START_BUDGET_MS);
  });
});
