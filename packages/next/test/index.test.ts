import { VERSION } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { engineVersion, part } from '../src/index.ts';

describe('next', () => {
  it('is built against the engine in this repo', () => {
    expect(part).toBe('next');
    expect(engineVersion).toBe(VERSION);
  });
});
