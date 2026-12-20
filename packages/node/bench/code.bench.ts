import type { IncomingMessage } from 'node:http';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { install, runWithContext } from '../src/index.ts';
import { createContext } from '../src/internal.ts';

// What the code hook adds to compiling a function inside a request: the
// lookup of the context and of the request's values in the source, and the
// tokenizer when one of them is in it. Validators and template engines may
// compile per request, so this is a per-call cost.

const plainFunction = globalThis.Function;
const plainRun = vm.runInNewContext;
install(
  { mode: 'block', rules: { 'code.sink': 'block' } },
  { sinks: [], log: false, status: false, hooks: { dispatch: false } },
);

const request = {
  method: 'GET',
  url: '/render?name=Ada%20Lovelace&page=2',
  headers: { host: 'shop.test', 'user-agent': 'Mozilla/5.0 Chrome/140.0' },
  rawHeaders: [],
  socket: { remoteAddress: '203.0.113.7' },
} as unknown as IncomingMessage;
const context = createContext(request);
const BODY = 'return "Hello Ada Lovelace, page " + page + " of " + pages + ".";';

const RUNNER = process.env.CI ? 3 : 1;
// Compiling the function itself costs several microseconds.
const COMPILE_BUDGET_MS = 0.01 * RUNNER;

describe('code hook, inside a request', () => {
  test('compiling code that holds a request value costs little more', async ({ bench }) => {
    const result = await bench.compare(
      bench('Function, no hook', () =>
        runWithContext(context, () => plainFunction('page', 'pages', BODY)),
      ),
      bench('Function, hooked', () =>
        runWithContext(context, () => Function('page', 'pages', BODY)),
      ),
      bench('vm, no hook', () => runWithContext(context, () => plainRun('"Ada Lovelace"'))),
      bench('vm, hooked', () =>
        runWithContext(context, () => vm.runInNewContext('"Ada Lovelace"')),
      ),
    );
    const mean = (name: string) => result.get(name).latency.mean;
    expect(mean('Function, hooked') - mean('Function, no hook')).toBeLessThan(COMPILE_BUDGET_MS);
    expect(mean('vm, hooked') - mean('vm, no hook')).toBeLessThan(COMPILE_BUDGET_MS);
  });
});
