import { describe, expect, it } from 'vitest';
import { scrub } from '../src/index.ts';

const inner = (value: unknown) => JSON.stringify({ payload: JSON.stringify(value) });

describe('secrets in JSON that an event repeats', () => {
  it('are masked when they are numbers', () => {
    expect(scrub('{"password": 12345678, "page": 2}')).toBe('{"password": [redacted], "page": 2}');
  });

  it('are masked in JSON inside JSON, and nothing around them', () => {
    const text = inner({ q: "' OR 1=1--", password: 'hunter2', api_key: 99887766, page: 2 });
    const clean = scrub(text);
    expect(clean).not.toMatch(/hunter2|99887766/);
    expect(clean).toContain("' OR 1=1--");
    expect(clean).toContain('page');
  });

  it('take a time that grows with the text, not faster', () => {
    const start = performance.now();
    for (const part of ['\\"a\\":\\"', '\\"a\\":1', '\\"key\\":\\"\\\\', '"key":1.'])
      scrub(part.repeat(40_000));
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
