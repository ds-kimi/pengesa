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

  it('are masked whole when they hold a quote or end with a backslash', () => {
    for (const password of ['hunt"er2', 'hunter2\\', 'a\\"er2', 'x\ny"er2']) {
      const clean = scrub(inner({ password, page: 2 }));
      expect(clean).not.toContain('er2');
      expect(clean).toContain('page');
    }
    // As PHP writes it: `json_encode` puts a backslash before each slash.
    const php = inner({ password: 'hunt/er2' }).replaceAll('/', '\\\\\\/');
    expect(scrub(php)).not.toContain('er2');
    expect(scrub('{"pwd": 12345678, "code": 500}')).toBe('{"pwd": [redacted], "code": 500}');
  });

  it('take a time that grows with the text, not faster', () => {
    const start = performance.now();
    for (const part of ['\\"a\\":\\"', '\\"a\\":1', '\\"key\\":\\"\\\\', '"key":1.', '\\'])
      scrub(part.repeat(40_000));
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
