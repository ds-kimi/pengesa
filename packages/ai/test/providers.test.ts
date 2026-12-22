import { describe, expect, it } from 'vitest';
import {
  type AiFetch,
  anthropicProvider,
  describeRequest,
  openAiProvider,
  resolveProvider,
  send,
} from '../src/index.ts';

const prompt = { system: 'sys', user: 'data', maxTokens: 100 };

describe('anthropic provider', () => {
  it('builds a Messages API request with the version header and server-side fallbacks', () => {
    const req = anthropicProvider({ apiKey: 'k' }).build(prompt);
    expect(req.url).toBe('https://api.anthropic.com/v1/messages');
    expect(req.headers).toMatchObject({
      'x-api-key': 'k',
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    });
    expect(req.body).toEqual({
      model: 'claude-opus-5-5',
      max_tokens: 12_100,
      system: 'sys',
      messages: [{ role: 'user', content: 'data' }],
      fallbacks: 'default',
    });
  });

  it('leaves fallbacks out for models that do not take them, and uses a bearer token without a key', () => {
    const req = anthropicProvider({
      model: 'claude-haiku-5-5',
      authToken: 't',
      baseUrl: 'http://x/',
    }).build(prompt);
    expect(req.url).toBe('http://x/v1/messages');
    expect(req.headers.authorization).toBe('Bearer t');
    expect(req.headers['anthropic-beta']).toBeUndefined();
    expect(req.body.fallbacks).toBeUndefined();
  });

  it('reads text blocks, skips others, and refuses to read a refusal', () => {
    const p = anthropicProvider({ apiKey: 'k' });
    const content = [
      { type: 'thinking', thinking: '' },
      { type: 'fallback', from: {}, to: {} },
      { type: 'text', text: 'a' },
      { type: 'text', text: 'b' },
    ];
    expect(p.read({ stop_reason: 'end_turn', content })).toBe('ab');
    expect(() => p.read({ stop_reason: 'refusal', content: [] })).toThrow(/declined/);
    expect(() => p.read({ content: [] })).toThrow(/no text/);
  });
});

describe('OpenAI-compatible provider', () => {
  it('builds a chat completions request and reads the first choice', () => {
    const p = openAiProvider({ model: 'm', apiKey: 'k', baseUrl: 'https://api.example/v1/' });
    const req = p.build(prompt);
    expect(req.url).toBe('https://api.example/v1/chat/completions');
    expect(req.headers.authorization).toBe('Bearer k');
    expect(req.body).toEqual({
      model: 'm',
      max_tokens: 100,
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'data' },
      ],
    });
    expect(p.read({ choices: [{ message: { content: 'hi' } }] })).toBe('hi');
    expect(() => p.read({ choices: [{ message: {}, finish_reason: 'length' }] })).toThrow(/length/);
  });
});

describe('resolveProvider', () => {
  it('follows flags, then PENGESA_AI_PROVIDER, then whichever key is set', () => {
    expect(resolveProvider({}, { ANTHROPIC_API_KEY: 'a' }).name).toBe('anthropic');
    expect(resolveProvider({}, { OPENAI_API_KEY: 'o', PENGESA_AI_MODEL: 'm' }).name).toBe('openai');
    const ollama = resolveProvider(
      { provider: 'ollama', model: 'llama' },
      { ANTHROPIC_API_KEY: 'a' },
    );
    expect(ollama.name).toBe('ollama');
    expect(ollama.build(prompt).url).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(ollama.build(prompt).headers.authorization).toBeUndefined();
  });

  it('says what to set instead of guessing', () => {
    expect(() => resolveProvider({}, {})).toThrow(/ANTHROPIC_API_KEY, or OPENAI_API_KEY/);
    expect(() => resolveProvider({ provider: 'ollama' }, {})).toThrow(
      /--model or set PENGESA_AI_MODEL/,
    );
    expect(() => resolveProvider({ provider: 'anthropic' }, {})).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => resolveProvider({ provider: 'gemini' }, {})).toThrow(/unknown AI provider/);
  });
});

describe('send and describeRequest', () => {
  it('posts the built request and names the provider and status on failure', async () => {
    const seen: string[] = [];
    const ok: AiFetch = async (url, init) => {
      seen.push(url, init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: [{ type: 'text', text: 'x' }] }),
        text: async () => '',
      };
    };
    const p = anthropicProvider({ apiKey: 'k' });
    expect(await send(p, prompt, ok)).toBe('x');
    expect(JSON.parse(seen[1] as string)).toMatchObject({ system: 'sys' });
    const bad: AiFetch = async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
      text: async () => 'slow down',
    });
    await expect(send(p, prompt, bad)).rejects.toThrow('anthropic answered HTTP 429: slow down');
  });

  it('prints the exact body with keys masked', () => {
    const text = describeRequest(anthropicProvider({ apiKey: 'sk-ant-secret' }).build(prompt));
    expect(text).not.toContain('sk-ant-secret');
    expect(text).toContain('x-api-key: [your key]');
    expect(text).toContain('"system": "sys"');
  });
});
