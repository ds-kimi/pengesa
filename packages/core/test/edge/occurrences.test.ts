import { describe, expect, it } from 'vitest';
import type { Candidate } from '../../src/detect/candidates.ts';
import { finderOf } from '../../src/detect/occurrences/finder.ts';
import { newBudget, offsetsOf } from '../../src/detect/occurrences/offsets.ts';
import { detectShellInjection, detectSqlInjection } from '../../src/index.ts';

// A value that repeats itself, inside a longer one that repeats the same:
// it occurs at every step, and each place overlaps the next.

const SIZE = 100_000;
const units = ['ab ', '. ', '$', '*', '=='];
const candidate = (text: string): Candidate => ({
  text,
  source: 'body',
  key: 'note',
  original: text,
});

/** Numbers that are the same at each run (mulberry32). */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below;
  };
}

/** Every place of `text`, one comparison after the other. */
function everyOffset(haystack: string, text: string): number[] {
  const all: number[] = [];
  for (let i = haystack.indexOf(text); i >= 0; i = haystack.indexOf(text, i + 1)) all.push(i);
  return all;
}

describe('a value that occurs thousands of times', () => {
  it.each(units)('is looked at in time that follows its length: %j', (unit) => {
    const post = unit.repeat(SIZE / unit.length);
    const values = [candidate(post), candidate(post.slice(0, SIZE / 2))];
    const start = performance.now();
    detectSqlInjection(`INSERT INTO posts VALUES ('${post}')`, values, { dialect: 'mysql' });
    detectSqlInjection(`SELECT 1 /* ${post} */`, values, { dialect: 'postgres' });
    detectShellInjection(`echo '${post}'`, values);
    // It took 3 to 10 seconds, and takes some 50 ms: far from both.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('is found at the same places as one comparison after the other finds', () => {
    const below = numbers(7);
    for (let round = 0; round < 500; round++) {
      const unit = Array.from({ length: 1 + below(5) }, () => 'ab'[below(2)]).join('');
      const run = unit.repeat(Math.ceil(400 / unit.length));
      const haystack = `${run}${'ab'[below(2)]}${run}`;
      const text = run.slice(below(4), 70 + below(200));
      expect(offsetsOf(haystack, text)).toEqual(everyOffset(haystack, text));
    }
  });

  it('does not hold the search for texts that nearly fit everywhere', () => {
    const run = (length: number) => '1||'.repeat(length / 3);
    const near = Array.from({ length: 50 }, (_, i) => candidate(`${run(600)}<${i}>${run(600)}`));
    const twice = run(150_000);
    const start = performance.now();
    detectSqlInjection(`INSERT INTO posts VALUES ('${run(300_000)}')`, near);
    detectSqlInjection(`INSERT INTO posts VALUES ('${twice}', '${twice}')`, [candidate(twice)]);
    // Minutes for the first and seconds for the second, before; now some 50 ms.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('does not hold the search for thousands of texts of one character', () => {
    const texts = Array.from({ length: 4_000 }, (_, i) => `${'-'.repeat(1 + (i % 60))}${i}`);
    const sql = `INSERT INTO posts VALUES (${texts.map((text) => `'${text}'`).join(',')})`;
    const values = texts.map(candidate);
    const start = performance.now();
    expect(detectSqlInjection(sql, values, { dialect: 'mysql' })).toBeUndefined();
    // Each was searched for four times from one end to the other: 5 s, now some 150 ms.
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it('is found by its rarest piece where indexOf finds it', () => {
    const below = numbers(11);
    for (let round = 0; round < 300; round++) {
      const mixed = (length: number) =>
        Array.from({ length }, () => ['a', 'ab', '1||', '<'][below(4)]).join('');
      const unit = mixed(1 + below(5));
      const haystack = `${mixed(below(200))}${unit.repeat(400)}${mixed(1200)}`;
      const at = below(haystack.length);
      const text = below(3)
        ? haystack.slice(at, at + 1 + below(400))
        : unit.repeat(1 + below(90)) + mixed(1);
      let from = below(2) * below(haystack.length);
      const find = finderOf(haystack);
      // The first texts are searched for one by one, the others with the places of the pieces.
      if (below(2)) for (let i = 0; i < 130; i++) find('absent');
      for (let i = 0; i < 5 && from >= 0; i++) {
        const at = haystack.indexOf(text, from);
        expect(find(text, from)).toBe(at);
        from = at < 0 ? -1 : at + 1;
      }
    }
  });

  it('does not hide behind copies of itself in a long string', () => {
    const value = '1 OR 1=1';
    const sql = `UPDATE notes SET body='${`${value} `.repeat(51_000)}' WHERE id=${value}`;
    expect(detectSqlInjection(sql, [candidate(value)])).toBeDefined();
  });

  it('is looked at as many times as the budget says', () => {
    const budget = { left: 10 };
    expect(offsetsOf('a'.repeat(500), 'a'.repeat(100), budget)).toHaveLength(42);
    expect(offsetsOf('a'.repeat(500), 'a'.repeat(100), budget)).toHaveLength(32);
    expect(newBudget().left).toBeGreaterThan(10);
  });

  it('does not hide the place where it breaks out', () => {
    const value = `${'ab '.repeat(200)}'`;
    const sql = `SELECT '${'ab '.repeat(400)}', '${value}'`;
    expect(detectSqlInjection(sql, [candidate(value)], { dialect: 'mysql' })).toBeDefined();
  });

  it('is balanced in a comment only when it closes what it opens, in that order', () => {
    const found = (value: string) =>
      detectSqlInjection(`SELECT 1 /* ${value} */`, [candidate(value)], { dialect: 'postgres' });
    expect(found('/* a */ b /* /* c */ */')).toBeUndefined();
    expect(found('*/ a, secret /*')).toBeDefined();
    expect(found('/* a */ */ b /*')).toBeDefined();
    expect(found('a /* b')).toBeDefined();
  });
});
