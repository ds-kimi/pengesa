import { describe, expect, it } from 'vitest';
import {
  blockedResponse,
  msUntilFree,
  rateLimitedError,
  rateLimitHeaders,
  retryOf,
} from '../src/index.ts';

const NO_HEADERS = { get: () => undefined };

describe('rate-limit answer', () => {
  it('waits into the next window when the current one alone is over', () => {
    const counts = { windowStart: 0, current: 4, previous: 0 };
    expect(msUntilFree(counts, 1000, 2, 250)).toBe(750 + 500);
  });

  it('waits for the previous window to decay otherwise', () => {
    const counts = { windowStart: 0, current: 1, previous: 4 };
    expect(msUntilFree(counts, 1000, 2, 0)).toBe(750);
    expect(msUntilFree({ ...counts, previous: 0 }, 1000, 2, 0)).toBe(0);
  });

  it('rounds the headers up to whole seconds, at least one', () => {
    expect(rateLimitHeaders({ limit: 5, windowMs: 60_000, resetMs: 1 })).toEqual({
      'retry-after': '1',
      'ratelimit-policy': '5;w=60',
      ratelimit: 'limit=5, remaining=0, reset=1',
    });
  });

  it('answers 429 on a rate limit and 403 otherwise', () => {
    const retry = { limit: 1, windowMs: 1000, resetMs: 1500 };
    const base = { path: '/api/x', headers: NO_HEADERS, ruleId: 'ratelimit' };
    expect(blockedResponse({ ...base, retry }, undefined)).toMatchObject({
      status: 429,
      headers: { 'retry-after': '2' },
    });
    expect(blockedResponse(base, undefined)).toMatchObject({ status: 403, headers: undefined });
  });

  it('gives browsers a page that follows their colour scheme and leaks no rule', () => {
    const browser = { get: (name: string) => (name === 'accept' ? 'text/html' : undefined) };
    const base = { path: '/x', headers: browser, ruleId: 'sqli.sink' };
    const page = blockedResponse(base, undefined).body;
    expect(page).toContain('<meta name="color-scheme" content="light dark">');
    expect(page).toContain('contact the site owner');
    expect(page).not.toContain('sqli');
    const limited = { limit: 1, windowMs: 1000, resetMs: 1 };
    expect(blockedResponse({ ...base, retry: limited }, undefined).body).toContain('try again');
  });

  it('lets a custom responder win, telling it the status and headers', () => {
    const retry = { limit: 1, windowMs: 1000, resetMs: 1500 };
    const seen: unknown[] = [];
    const answer = blockedResponse({ path: '/', headers: NO_HEADERS, ruleId: 'r', retry }, (r) => {
      seen.push([r.status, r.responseHeaders?.['retry-after']]);
      return { status: 503, contentType: 'text/plain', body: 'busy' };
    });
    expect(answer.status).toBe(503);
    expect(seen).toEqual([[429, '2']]);
  });

  it('carries the retry on a guard error, read back by shape', () => {
    const retry = { limit: 1, windowMs: 1000, resetMs: 10 };
    const error = rateLimitedError('ratelimit', retry);
    expect(error.code).toBe('PENGESA_BLOCKED');
    expect(retryOf(error)).toEqual(retry);
    expect(retryOf(new Error('x'))).toBeUndefined();
  });
});
