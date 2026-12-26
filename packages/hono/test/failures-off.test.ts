import { expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';

it('starts with a limit on failures when it is switched off', () => {
  const rateLimits = [{ id: 'login', limit: 2, window: '1m', count: 'failures' as const }];
  expect(() => pengesa({ mode: 'off', rateLimits }, { log: false, sinks: [] })).not.toThrow();
});
