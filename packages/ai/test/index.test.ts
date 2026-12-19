import { VERSION } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { engineVersion, part } from '../src/index.ts';

describe('ai', () => {
  it('is built against the engine in this repo', () => {
    expect(part).toBe('ai');
    expect(engineVersion).toBe(VERSION);
  });
});
