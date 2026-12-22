import { describe, expect, it } from 'vitest';
import {
  anthropicProvider,
  openAiProvider,
  redactForAi,
  resolveProvider,
  scrub,
} from '../src/index.ts';
import { sample } from './support.ts';

const prompt = { system: 's', user: 'u', maxTokens: 1000 };
const anthropic = anthropicProvider({ apiKey: 'k' });

describe('the limit of an answer', () => {
  it('leaves room for the thinking that the API counts in it', () => {
    expect(anthropic.build(prompt).body.max_tokens).toBe(13_000);
    const openai = resolveProvider({ provider: 'openai', model: 'm' }, { OPENAI_API_KEY: 'k' });
    expect(openai.build(prompt).body).toMatchObject({ max_completion_tokens: 13_000 });
    expect(openai.build(prompt).body).not.toHaveProperty('max_tokens');
    const most = openai.build({ ...prompt, maxTokens: 16_000 }).body;
    expect(most.max_completion_tokens).toBe(16_384);
    const local = openAiProvider({ model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' });
    expect(local.build(prompt).body).toMatchObject({ max_tokens: 1000 });
  });

  it('is said when it cut the answer', () => {
    const content = [{ type: 'text', text: 'Do not' }];
    expect(anthropic.read({ stop_reason: 'max_tokens', content })).toMatch(/^Do not\n\n\(.*cut/);
    const choices = [{ message: { content: 'Do not' }, finish_reason: 'length' }];
    const other = openAiProvider({ model: 'm', baseUrl: 'http://x' });
    expect(other.read({ choices })).toMatch(/^Do not\n\n\(.*cut/);
  });
});

describe('the provider', () => {
  it('asks for a fallback on each model that takes one', () => {
    for (const model of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5'])
      expect(anthropicProvider({ apiKey: 'k', model }).build(prompt).body.fallbacks).toBe(
        'default',
      );
  });

  it('takes an empty variable for one that is not set', () => {
    const empty = { PENGESA_AI_MODEL: '', PENGESA_AI_BASE_URL: '', OPENAI_BASE_URL: '' };
    const first = resolveProvider({ provider: '' }, { ...empty, ANTHROPIC_API_KEY: 'k' });
    expect(first.model).toBe('claude-opus-5-5');
    expect(first.build(prompt).url).toBe('https://api.anthropic.com/v1/messages');
    const env = { ...empty, OPENAI_API_KEY: 'k' };
    const second = resolveProvider({ provider: 'openai', model: 'm' }, env);
    expect(second.build(prompt).url).toBe('https://api.openai.com/v1/chat/completions');
  });
});

describe('redaction', () => {
  const sent = (ip: string, value: string) => {
    const request = { method: 'GET', path: '/', ip };
    const findings = [{ ...sample().findings[0]!, value }];
    return redactForAi([sample({ request, findings })])[0]?.findings[0]?.value;
  };

  it('gives no other address the name of the client', () => {
    expect(sent('10.0.0.1', '10.0.0.12, 110.0.0.1, 10.0.0.1:80')).toBe(
      '10.0.0.12, 110.0.0.1, client-1:80',
    );
    expect(sent('10.0.0.1', 'a%2010.0.0.1 ::ffff:10.0.0.1')).toBe('a%20client-1 ::ffff:client-1');
    expect(sent('2001:db8::1', '2001:DB8::1 2001:db8::12')).toBe('client-1 2001:db8::12');
  });

  it('masks the login in an address, and the short names of a secret', () => {
    expect(scrub('https://bob:hunter2@host/x')).toBe('https://[redacted]@host/x');
    expect(scrub('postgres://u:pw@db.example.com/x')).toBe(
      'postgres://[redacted]@db.example.com/x',
    );
    expect(scrub('?pwd=abc&otp=123456&user[password]=x&a=1')).toBe(
      '?pwd=[redacted]&otp=[redacted]&user[password]=[redacted]&a=1',
    );
  });

  it('stays linear on names and addresses that never end', () => {
    const started = performance.now();
    for (const part of ['key', '://', '://a:', '?a', 'a@']) scrub(part.repeat(30_000));
    expect(performance.now() - started).toBeLessThan(500);
  });
});
