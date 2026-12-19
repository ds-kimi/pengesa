import { VERSION } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { engineVersion, part } from '../src/index.ts';

describe('hono', () => {
  it('is built against the engine in this repo', () => {
    expect(part).toBe('hono');
    expect(engineVersion).toBe(VERSION);
  });
});
