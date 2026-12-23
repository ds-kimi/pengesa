import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { openAiProvider, parseSuggestion, parseTriage, scrub, send } from '../src/index.ts';
import type { AiFetch } from '../src/providers/types.ts';
import { sample } from './support.ts';

const verdict = { n: 1, verdict: 'attack', reason: 'a [quoted] value' };

describe('an answer that wraps its JSON in prose', () => {
  it.each([
    `Here are the verdicts [1 event]:\n${JSON.stringify([verdict])}`,
    `${JSON.stringify([verdict])}\nSee [the docs] for more.`,
    `<think>The format is [{"n": 1, ...}], so</think>\n${JSON.stringify([verdict])}`,
  ])('is read past other brackets: %s', (text) => {
    expect(parseTriage(text, 1)).toEqual([verdict]);
  });

  it('is read past the braces of a payload it quotes', () => {
    const text = `The body {"$ne": } is odd.\n${JSON.stringify(verdict)}\nUse {this}.`;
    expect(parseSuggestion(text, sample()).verdict).toBe('attack');
  });

  it('is given up in a time that does not grow with its brackets', () => {
    const started = performance.now();
    expect(parseTriage('[]x'.repeat(100_000), 1)).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('what is sent', () => {
  it('holds no email that a comment or a number follows', () => {
    for (const text of ['ann@example.com-- ', 'ann@example.com-1', 'ann@example.com.1'])
      expect(scrub(text)).not.toContain('ann');
    expect(scrub('ann@example.com-- ')).toBe('[email]-- ');
    expect(scrub('lodash@4.17.21')).toBe('lodash@4.17.21');
  });
});

describe('a secret in a text', () => {
  it('is masked in JSON, and whole when a password holds an @', () => {
    expect(scrub('{"password": "hunt\\"er2", "q": "x"}')).toBe(
      '{"password": [redacted], "q": "x"}',
    );
    expect(scrub('http://u:p@ss@db/x')).toBe('http://[redacted]@db/x');
    expect(scrub('http://db:80?mail=a@b')).toBe('http://db:80?mail=a@b');
  });

  it('is looked for in a time that grows with the text', () => {
    const started = performance.now();
    for (const text of ['://a:', '"a":"\\', '"a" : '].map((part) => part.repeat(40_000)))
      scrub(text);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('a provider that cannot be reached', () => {
  it('is named, with its address and the cause', async () => {
    const server = createServer();
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as { port: number };
    await new Promise((done) => server.close(done));
    const baseUrl = `http://127.0.0.1:${port}/v1`;
    const provider = openAiProvider({ name: 'ollama', model: 'm', baseUrl });
    const prompt = { system: 's', user: 'u', maxTokens: 10 };
    const failed = send(provider, prompt, fetch as unknown as AiFetch);
    await expect(failed).rejects.toThrow(/^ollama at http:\/\/127\.0\.0\.1:\d+ .*ECONNREFUSED/);
  });
});
