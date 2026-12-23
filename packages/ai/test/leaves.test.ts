import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  type AiFetch,
  anthropicProvider,
  openAiProvider,
  redactForAi,
  scrub,
  send,
} from '../src/index.ts';
import { sample } from './support.ts';

const prompt = { system: 's', user: 'u', maxTokens: 10 };

describe('what leaves the machine', () => {
  it('masks an email in the forms a URL and a language give it', () => {
    expect(scrub('/reset?email=ana%40example.com&page=2')).toBe('/reset?email=[email]&page=2');
    expect(scrub('/x?u=ana%2540example.com')).toBe('/x?u=[email]');
    expect(scrub('rené@example.fr, иван@пример.рф, a@b.xn--p1ai')).toBe(
      '[email], [email], [email]',
    );
    expect(scrub("%40x' OR 1=1")).toBe("%40x' OR 1=1");
  });

  it('masks tokens shorter than forty characters by their shape', () => {
    expect(scrub(`/reset/${'0a1b2c3d'.repeat(4)}`)).toBe('/reset/[token]');
    expect(scrub(`k AIza${'b'.repeat(35)}`)).toBe('k [token]');
    expect(scrub(`glpat-${'c'.repeat(20)} xoxb-1234567890-abc sk-${'d'.repeat(20)}`)).toBe(
      '[token] [token] [token]',
    );
    expect(scrub('password=hunter2&a=1')).toBe('password=[redacted]&a=1');
    const id = '0b0e9f0c-52f5-4b5c-9a53-0f1f2f3f4f5f';
    expect(scrub(`/orders/${id}`)).toBe(`/orders/${id}`);
  });

  it('replaces the address of the client in texts too, and no address an attack aims at', () => {
    const request = { method: 'GET', path: '/?from=203.0.113.7', ip: '203.0.113.7' };
    const value = 'http://169.254.169.254/';
    const findings = [{ ...sample().findings[0]!, reason: '203.0.113.7 is denied', value }];
    const sent = JSON.stringify(redactForAi([sample({ request, findings })]));
    expect(sent).not.toContain('203.0.113.7');
    expect(sent).toContain('client-1 is denied');
    expect(sent).toContain('169.254.169.254');
  });

  it('sends the line that made the call, read again like every text', () => {
    const [first] = sample().findings;
    const via = ['app/ana@example.com/route.ts:9'];
    const [sent] = redactForAi([sample({ findings: [{ ...first!, at: 'lib/db.ts:14', via }] })]);
    expect(sent?.findings[0]).toMatchObject({
      at: 'lib/db.ts:14',
      via: ['app/[email-1]/route.ts:9'],
    });
  });

  it('follows no redirect, which would take the key and the events to another host', async () => {
    let reached = 0;
    const other = createServer((_req, res) => res.end(`${++reached}`));
    await new Promise<void>((done) => other.listen(0, '127.0.0.1', done));
    const port = (server: typeof other) => (server.address() as { port: number }).port;
    const first = createServer((_req, res) =>
      res.writeHead(307, { location: `http://127.0.0.1:${port(other)}/` }).end(),
    );
    await new Promise<void>((done) => first.listen(0, '127.0.0.1', done));
    const provider = anthropicProvider({ apiKey: 'k', baseUrl: `http://127.0.0.1:${port(first)}` });
    await expect(send(provider, prompt, fetch as unknown as AiFetch)).rejects.toThrow();
    expect(reached).toBe(0);
    other.close();
    first.close();
  });
});

describe('answers of another form', () => {
  const answer =
    (json: () => Promise<unknown>): AiFetch =>
    async () => ({
      ok: true,
      status: 200,
      json,
      text: async () => '',
    });
  it('names the provider when the answer is a page or empty', async () => {
    for (const provider of [
      anthropicProvider({ apiKey: 'k' }),
      openAiProvider({ model: 'm', baseUrl: 'http://x' }),
    ]) {
      const page = answer(async () => JSON.parse('<html>'));
      await expect(send(provider, prompt, page)).rejects.toThrow(`${provider.name} answered with`);
      await expect(
        send(
          provider,
          prompt,
          answer(async () => null),
        ),
      ).rejects.toThrow('no text');
    }
    const odd = answer(async () => ({ content: [null, { type: 'text', text: 'a' }] }));
    expect(await send(anthropicProvider({ apiKey: 'k' }), prompt, odd)).toBe('a');
  });
});
