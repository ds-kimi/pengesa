import { describe, expect, it } from 'vitest';
import { STATE_KEY, VERSION } from '../src/index.ts';

describe('core', () => {
  it('uses a registered symbol for shared state', () => {
    expect(STATE_KEY).toBe(Symbol.for('pengesa'));
    expect(typeof VERSION).toBe('string');
  });
});
