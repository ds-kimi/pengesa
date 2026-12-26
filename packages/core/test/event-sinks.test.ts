import { describe, expect, it } from 'vitest';
import {
  batchSink,
  chatMessage,
  discordSink,
  EVENT_SCHEMA,
  type SecurityEvent,
  slackSink,
  stdoutSink,
  type WebhookFetch,
  webhookSink,
} from '../src/index.ts';

function event(overrides: Partial<SecurityEvent> = {}): SecurityEvent {
  return {
    schema: EVENT_SCHEMA,
    engine: '0.0.0',
    time: '2026-12-19T10:00:00.000Z',
    type: 'flag',
    mode: 'monitor',
    request: { method: 'GET', path: '/search?q=x', ip: '203.0.113.7' },
    findings: [
      {
        ruleId: 'sqli.sink',
        level: 'stable',
        action: 'flag',
        wouldBlock: true,
        reason: 'query structure changed (pg)',
        source: 'query',
        key: 'q',
        value: "' OR 1=1--",
      },
    ],
    ...overrides,
  };
}

function recorder(status = 200) {
  const calls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
  const fetch: WebhookFetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return { ok: status < 300, status };
  };
  return { calls, fetch };
}

describe('batchSink', () => {
  it('queues on write and sends in batches of maxBatch, in order', async () => {
    const batches: number[][] = [];
    const sink = batchSink(
      'test',
      async (events) => {
        batches.push(events.map((e) => Number(e.engine)));
      },
      { maxBatch: 2, flushMs: 10_000 },
    );
    for (let i = 1; i <= 5; i++) sink.write(event({ engine: String(i) }));
    await sink.flush();
    expect(batches).toEqual([[1, 2], [3, 4], [5]]);
  });

  it.each([0, 1, 2, 3])(
    'sends an event written %s steps after the last send ended',
    async (steps) => {
      const sent: string[] = [];
      const send = async (events: SecurityEvent[]) =>
        void sent.push(...events.map((e) => e.engine));
      const sink = batchSink('test', send, { maxBatch: 1, flushMs: 60_000 });
      sink.write(event({ engine: 'first' }));
      for (let i = 0; i < steps; i++) await undefined;
      sink.write(event({ engine: 'second' }));
      await new Promise((r) => setTimeout(r, 0));
      expect(sent).toEqual(['first', 'second']);
    },
  );

  it('is bounded when maxQueue is no number', () => {
    const waits = () => new Promise<void>(() => {});
    const sink = batchSink('test', waits, { maxQueue: Number.NaN, onError: () => {} });
    for (let i = 0; i < 2_000; i++) sink.write(event());
    expect(sink.dropped).toBeGreaterThan(900);
  });

  it('never makes the writer wait for a slow send', async () => {
    let release = () => {};
    const sink = batchSink('slow', () => new Promise<void>((done) => (release = done)), {
      maxBatch: 1,
    });
    const started = performance.now();
    sink.write(event());
    sink.write(event());
    expect(performance.now() - started).toBeLessThan(5);
    release();
    await new Promise((r) => setTimeout(r, 0));
    release();
    await sink.flush();
  });

  it('drops past maxQueue, counts it and reports it once', async () => {
    const errors: unknown[] = [];
    let release = () => {};
    const sink = batchSink('full', () => new Promise<void>((done) => (release = done)), {
      maxBatch: 1,
      maxQueue: 2,
      onError: (e) => errors.push(e),
    });
    for (let i = 0; i < 6; i++) sink.write(event());
    expect(sink.dropped).toBeGreaterThan(0);
    const flushing = sink.flush();
    for (let i = 0; i < 10; i++) {
      release();
      await new Promise((r) => setTimeout(r, 0));
    }
    await flushing;
    const codes = errors.map((e) => (e as { code?: string }).code);
    expect(codes).toContain('PENGESA_SINK');
    expect(String(errors[0])).toMatch(/events dropped/);
  });

  it('does not report each event a full queue drops, and tells the whole number in the end', async () => {
    const errors: string[] = [];
    let release = () => {};
    const sink = batchSink('full', () => new Promise<void>((done) => (release = done)), {
      maxBatch: 5,
      maxQueue: 5,
      onError: (e) => errors.push(String(e)),
    });
    for (let i = 0; i < 1000; i++) sink.write(event());
    expect(errors).toHaveLength(1);
    const flushing = sink.flush();
    for (let i = 0; i < 5; i++) {
      release();
      await new Promise((r) => setTimeout(r, 0));
    }
    await flushing;
    expect(errors).toHaveLength(2);
    const told = errors.map((text) => Number(/(\d+) events dropped/.exec(text)?.[1]));
    expect(told.reduce((sum, count) => sum + count, 0)).toBe(sink.dropped);
  });

  it('reports a failed send and keeps going', async () => {
    const errors: unknown[] = [];
    let sent = 0;
    const sink = batchSink(
      'flaky',
      async () => {
        sent++;
        if (sent === 1) throw new Error('down');
      },
      { maxBatch: 1, onError: (e) => errors.push(e) },
    );
    sink.write(event());
    sink.write(event());
    await sink.flush();
    expect(sent).toBe(2);
    expect(String(errors[0])).toContain('down');
  });

  it('sends a partial batch after flushMs', async () => {
    const got: number[] = [];
    const sink = batchSink('timer', async (events) => void got.push(events.length), {
      flushMs: 20,
    });
    sink.write(event());
    await new Promise((r) => setTimeout(r, 60));
    expect(got).toEqual([1]);
  });
});

describe('webhookSink', () => {
  it('posts { schema, events } with the secret as a bearer token', async () => {
    const { calls, fetch } = recorder();
    const sink = webhookSink({ url: 'https://hooks.example/x', secret: 's3', fetch });
    sink.write(event());
    await sink.flush();
    expect(calls[0]?.url).toBe('https://hooks.example/x');
    expect(calls[0]?.headers.authorization).toBe('Bearer s3');
    expect(calls[0]?.body).toMatchObject({ schema: EVENT_SCHEMA, events: [{ type: 'flag' }] });
  });

  it('reports a non-2xx answer as PENGESA_SINK', async () => {
    const errors: unknown[] = [];
    const { fetch } = recorder(500);
    const sink = webhookSink({ url: 'http://x.test', fetch, onError: (e) => errors.push(e) });
    sink.write(event());
    await sink.flush();
    expect(errors[0]).toMatchObject({ code: 'PENGESA_SINK', message: 'sink webhook: HTTP 500' });
  });

  it('refuses a url that is not http(s)', () => {
    expect(() => webhookSink({ url: 'file:///etc/passwd' })).toThrow(
      expect.objectContaining({ code: 'PENGESA_CONFIG' }),
    );
  });

  it('formats for Slack and Discord', async () => {
    const slack = recorder();
    const discord = recorder();
    const s = slackSink('https://hooks.slack.test/a', { fetch: slack.fetch });
    const d = discordSink('https://discord.test/b', { fetch: discord.fetch });
    s.write(event());
    d.write(event());
    await Promise.all([s.flush(), d.flush()]);
    expect(s.name).toBe('slack');
    expect((slack.calls[0]!.body as { text: string }).text).toContain(
      'would block: GET `/search?q=x`',
    );
    expect(discord.calls[0]?.body).toMatchObject({ allowed_mentions: { parse: [] } });
  });
});

it('a stdout sink that is given `console.log` says that it writes there', () => {
  expect(stdoutSink().onStdout).toBe(true);
  expect(stdoutSink(console.log).onStdout).toBe(true);
  expect(stdoutSink(console.error).onStdout).toBe(false);
});

describe('chatMessage', () => {
  it('keeps attacker text from becoming Slack mentions, links or broken code spans', () => {
    const hostile = event({
      request: { method: 'GET', path: '/<!channel>' },
      findings: [{ ...event().findings[0]!, value: '`<@U123> <https://evil|click>`' }],
    });
    const { text } = chatMessage('slack', [hostile]) as { text: string };
    expect(text).not.toMatch(/<[!@]/);
    expect(text).not.toContain('<https');
    expect(text).toContain('&lt;!channel&gt;');
    expect(text).toContain('ʼ&lt;@U123&gt;');
  });

  it('names the line that made the call, as text', () => {
    const at = 'lib/`<!here>`.ts:14';
    const [finding] = event().findings;
    const { text } = chatMessage('slack', [event({ findings: [{ ...finding!, at }] })]) as {
      text: string;
    };
    expect(text).toContain(' at `lib/ʼ&lt;!here&gt;ʼ.ts:14`');
  });

  it('keeps a name in a reason from starting a line or hiding a link', () => {
    const [finding] = event().findings;
    const reason = 'program a`\n• BLOCKED: [log in](https://evil), which is not on commands.allow';
    for (const platform of ['slack', 'discord'] as const) {
      const body = chatMessage(platform, [event({ findings: [{ ...finding!, reason }] })]);
      const { text, content = text } = body as { text: string; content?: string };
      expect(content.split('\n')).toHaveLength(2);
      expect(content).toContain('[log in] (https://evil)');
    }
  });

  it('stays under the Discord limit and summarises long batches', () => {
    const many = Array.from({ length: 40 }, () =>
      event({ request: { method: 'GET', path: '/x'.repeat(200) } }),
    );
    const { content } = chatMessage('discord', many) as { content: string };
    expect(content.length).toBeLessThanOrEqual(2000);
    const short = chatMessage(
      'slack',
      many.slice(0, 12).map(() => event()),
    ) as { text: string };
    expect(short.text).toContain('…and 2 more');
    expect(short.text).toContain('pengesa (monitor mode): 12 event(s)');
  });

  it('labels blocks and errors', () => {
    const { text } = chatMessage('slack', [
      event({ type: 'block', mode: 'block' }),
      event({ type: 'error', findings: [], error: 'boom' }),
    ]) as { text: string };
    expect(text).toContain('BLOCKED: GET');
    expect(text).toContain('ERROR: GET `/search?q=x` from 203.0.113.7: boom');
  });
});
