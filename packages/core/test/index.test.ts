import { describe, expect, it } from 'vitest';
import {
  blockedError,
  count,
  isBlockedError,
  PengesaError,
  STATE_KEY,
  sharedState,
  VERSION,
} from '../src/index.ts';

describe('shared state', () => {
  it('lives behind a registered symbol, shared by every copy', () => {
    expect(STATE_KEY).toBe(Symbol.for('pengesa'));
    const a = sharedState(VERSION);
    const b = sharedState('9.9.9');
    expect(a).toBe(b);
    expect((globalThis as Record<symbol, unknown>)[Symbol.for('pengesa')]).toBe(a);
    count(a, 'x');
    count(b, 'x', 2);
    expect(a.counters.get('x')).toBe(3);
  });
});

describe('errors', () => {
  it('are recognised by code, not by class', () => {
    expect(isBlockedError(blockedError('sqli.sink', 'x'))).toBe(true);
    expect(isBlockedError({ code: 'PENGESA_BLOCKED' })).toBe(true);
    expect(
      isBlockedError(new TypeError('fetch failed', { cause: { code: 'PENGESA_BLOCKED' } })),
    ).toBe(true);
    expect(isBlockedError(new PengesaError('PENGESA_CONFIG', 'x'))).toBe(false);
    expect(isBlockedError(null)).toBe(false);
    expect(blockedError('r', 'why')).toMatchObject({ code: 'PENGESA_BLOCKED', ruleId: 'r' });
  });
});
