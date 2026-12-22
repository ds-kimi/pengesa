import { afterEach, describe, expect, it, vi } from 'vitest';
import { type JudgeOptions, judge } from '../src/index.ts';
import { reported } from './support.ts';

const KEYS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY'];
const OURS = ['PENGESA_AI_PROVIDER', 'PENGESA_AI_MODEL', 'PENGESA_AI_BASE_URL'];

function environment(values: Record<string, string>): void {
  for (const name of [...KEYS, ...OURS]) vi.stubEnv(name, values[name]);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** The request sent for one review with these options. */
async function sentBy(options: JudgeOptions) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    sent.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
    return { ok: false, status: 500, text: async () => '' };
  });
  const reviewer = judge(options);
  reviewer.start({ hold: () => {}, onError: () => {}, now: Date.now });
  reviewer.observe('c', reported('x'));
  await reviewer.decide('c');
  return sent[0];
}

describe('judge options', () => {
  it('names every problem at start-up', () => {
    const bad = { minReports: 0, window: 'soon', budget: { perDay: 1.5 }, ask: 1, hodl: '1m' };
    expect(() => judge(bad as unknown as JudgeOptions)).toThrow(
      /hodl[\s\S]*ask must[\s\S]*minReports[\s\S]*window must[\s\S]*budget\.perDay/,
    );
  });

  it('says what to set when there is no provider or no model', () => {
    environment({});
    expect(() => judge()).toThrow(/set ANTHROPIC_API_KEY/);
    expect(() => judge({ provider: 'ollama' })).toThrow(/pass `model` or set PENGESA_AI_MODEL/);
  });

  it('uses a small Claude model unless one is named, and a local server when asked to', async () => {
    environment({ ANTHROPIC_API_KEY: 'k' });
    expect(await sentBy({})).toMatchObject({
      url: 'https://api.anthropic.com/v1/messages',
      body: { model: 'claude-haiku-5-5' },
    });
    expect((await sentBy({ model: 'claude-opus-5-6' }))?.body.model).toBe('claude-opus-5-6');
    const local = await sentBy({ provider: 'ollama', model: 'm' });
    expect(local?.url).toBe('http://127.0.0.1:11434/v1/chat/completions');
  });
});
