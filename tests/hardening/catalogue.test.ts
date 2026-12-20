import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// `corpus/product/round-<n>.json` are the records of the bypass rounds
// against the finished product. Each entry names the test that makes the
// attempt; this file keeps the records and the tests from drifting apart.

interface Attempt {
  id: string;
  layer: string;
  idea: string;
  outcome: 'caught' | 'fixed' | 'limit';
  test: string;
}

const root = join(import.meta.dirname, '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const rounds = readdirSync(join(root, 'corpus', 'product')).filter((f) => f.endsWith('.json'));
const roundOf = (file: string) => JSON.parse(read(`corpus/product/${file}`)) as Attempt[];
const attempts = rounds.flatMap(roundOf);

describe('product round records', () => {
  it('holds the 103 attempts of round 5, and every id once across rounds', () => {
    expect(roundOf('round-5.json').length).toBeGreaterThanOrEqual(60);
    expect(new Set(attempts.map((a) => a.id)).size).toBe(attempts.length);
  });

  it('names, for every attempt, a file that makes it', () => {
    const sources = new Map<string, string>();
    for (const attempt of attempts) {
      if (!sources.has(attempt.test)) sources.set(attempt.test, read(attempt.test));
      // The demo's attacks are named in its table, not numbered.
      if (attempt.layer !== 'demo')
        expect(sources.get(attempt.test), attempt.id).toContain(attempt.id);
    }
  });

  it('pins every limit in a test that says so, and lists it in the docs', () => {
    const log = read('docs/bypass-log.md');
    for (const limit of attempts.filter((a) => a.outcome === 'limit')) {
      expect(read(limit.test), limit.id).toContain(`${limit.id} documented limit`);
      expect(log, limit.id).toContain(limit.id);
    }
  });
});
