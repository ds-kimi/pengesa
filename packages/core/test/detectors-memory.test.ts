import { describe, expect, it } from 'vitest';
import { createEntries, MAX_ALL_VALUES, MAX_ENTRIES } from '../src/detectors/memory/entries.ts';
import { createMemory } from '../src/detectors/memory/memory.ts';
import { MAX_VALUES, scopeOf } from '../src/detectors/memory/scope.ts';

describe('the memory of a detector', () => {
  it('holds its bounds under 100,000 clients', () => {
    const entries = createEntries();
    let most = 0;
    for (let i = 0; i < 100_000; i++) {
      const client = scopeOf(entries, `:ip ${i}`, () => 0);
      client.hit('page', 1000);
      for (let j = 0; j < 20; j++) client.seen('id', `${i}-${j}`, 1000);
      most = Math.max(most, entries.byKey.size);
    }
    expect(most).toBeLessThanOrEqual(MAX_ENTRIES);
    expect(entries.values).toBeLessThanOrEqual(MAX_ALL_VALUES);
    const held = [...entries.byKey.values()].reduce((n, entry) => n + entry.values.size, 0);
    expect(entries.values).toBe(held);
  });

  it('forgets the client not seen for longest first', () => {
    const memory = createMemory(() => 0);
    memory.of('old').hit('a', 1000);
    memory.of('busy').hit('a', 1000);
    for (let i = 0; i < MAX_ENTRIES + 10; i++) {
      memory.of(`c${i}`).hit('a', 1000);
      if (i % 1000 === 0) memory.of('busy').hit('a', 1000);
    }
    expect(memory.of('old').hit('a', 1000)).toBe(1);
    expect(memory.of('busy').hit('a', 1000)).toBeGreaterThan(20);
  });

  it('counts different values exactly, up to its limit', () => {
    const scope = createMemory(() => 0).of('a');
    const long = 'x'.repeat(150);
    let last = 0;
    for (let i = 0; i < MAX_VALUES + 50; i++) last = scope.seen('id', `${long}${i % 1200}`, 1000);
    expect(last).toBe(MAX_VALUES);
    const few = createMemory(() => 0).of('a');
    for (let i = 0; i < 5000; i++) last = few.seen('id', String(i % 700), 1000);
    expect(last).toBe(700);
  });

  it('starts again when a window is over, and gives back what it held', () => {
    let time = 0;
    const entries = createEntries();
    const scope = scopeOf(entries, 'a', () => time);
    for (const value of ['1', '2', '3']) scope.seen('id', value, 1000);
    time = 1000;
    expect(scope.seen('id', '4', 1000)).toBe(1);
    expect(entries.values).toBe(1);
  });

  it('keeps no text of a key or a value', () => {
    const entries = createEntries();
    const scope = scopeOf(entries, ':ip 192.0.2.1', () => 0);
    scope.hit('SECRET-COUPON', 1000);
    scope.seen('SECRET-KEY', 'SECRET-VALUE', 1000);
    const held = [...entries.byKey].map(([key, entry]) => `${key} ${[...entry.values].join()}`);
    expect(held).toHaveLength(2);
    expect(held.join()).not.toContain('SECRET');
  });

  it('keeps clients, everyone, uses and values apart', () => {
    const memory = createMemory(() => 0);
    const [a, b] = [memory.of('a'), memory.of('b')];
    expect([a.hit('k', 9), a.hit('k', 9), b.hit('k', 9)]).toEqual([1, 2, 1]);
    expect([a.everyone.hit('k', 9), b.everyone.hit('k', 9)]).toEqual([1, 2]);
    expect([a.seen('k', 'x', 9), a.seen('k', 'x', 9), b.seen('k', 'y', 9)]).toEqual([1, 1, 1]);
  });
});
