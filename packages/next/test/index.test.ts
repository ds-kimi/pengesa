import { VERSION } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import * as edge from '../src/edge.ts';
import * as node from '../src/index.ts';

describe('next', () => {
  it('is built against the engine in this repo', () => {
    expect(node.part).toBe('next');
    expect(node.engineVersion).toBe(VERSION);
  });

  it('offers the same functions on the Edge entry, where they do nothing', () => {
    const db = { query: () => 'untouched' };
    expect(edge.register({ mode: 'block' })).toBeUndefined();
    expect(edge.guard(db)).toBe(db);
    expect(Object.keys(db)).toEqual(['query']);
    for (const name of ['register', 'guard', 'isBlockedError', 'part', 'engineVersion']) {
      expect(edge).toHaveProperty(name);
      expect(node).toHaveProperty(name);
    }
  });

  it('does nothing when Next runs it for the Edge runtime', () => {
    const before = process.env.NEXT_RUNTIME;
    process.env.NEXT_RUNTIME = 'edge';
    try {
      node.register({ mode: 'block' }, { log: false });
      expect(node.hookReport().hooks).toEqual([]);
    } finally {
      if (before === undefined) delete process.env.NEXT_RUNTIME;
      else process.env.NEXT_RUNTIME = before;
    }
  });
});
