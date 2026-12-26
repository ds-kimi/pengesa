import { install } from '@pengesa/node';
import { expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { recorder } from './support/app.ts';

// A preload file that leaves HTTP servers alone: nobody sees the answers, and
// a limit that counts them would never refuse anybody.

const { sinks } = recorder();
const rateLimits = [
  { id: 'login', path: '/login', limit: 2, window: '1m', count: 'failures' as const },
];

it('refuses a limit on failures when the preload did not hook dispatch', () => {
  install({ rateLimits }, { sinks, log: false, hooks: { dispatch: false } });
  expect(() => pengesa({ rateLimits }, { sinks, log: false })).toThrow(/"failures" needs/);
});
