import { describe, expect, it } from 'vitest';
import {
  batchSink,
  compilePathPattern,
  createEngine,
  MemoryStore,
  resolveConfig,
  type SecurityEvent,
  stdoutSink,
  WaveTracker,
} from '../src/index.ts';

// What a client can make pengesa keep, and what is said about a setting
// that does nothing.

const LIMIT = { id: 'all', limit: 5, window: '1m' };
const request = { method: 'GET', url: '/', socketIp: '203.0.113.5' };

describe('what a client can make it keep', () => {
  it('counts under a short key, a different one for each long value', async () => {
    const store = new MemoryStore();
    const key = (r: { headers: ReadonlyMap<string, string> }) => r.headers.get('x-key');
    const engine = createEngine(
      { rateLimits: [{ ...LIMIT, limit: 1, key }], mode: 'block' },
      { env: {}, sinks: [], store },
    );
    const send = async (value: string) =>
      (await engine.inspect({ ...request, headers: { 'x-key': value } })).action;
    const long = 'k'.repeat(10_000);
    expect(await send(`${long}a`)).toBe('allow');
    expect(await send(`${long}b`)).toBe('allow');
    expect(await send(`${long}a`)).toBe('block');
    expect(Math.max(...[...store.entries.keys()].map((name) => name.length))).toBeLessThan(200);
  });

  it('keeps the start of a long probe path, and still tells the paths apart', () => {
    const waves = new WaveTracker();
    const paths = Array.from({ length: 15 }, (_, i) => `/${'a'.repeat(10_000)}/${i}`);
    const [wave] = paths
      .map((path) => waves.record('203.0.113.5', path, ['probe.dotenv'], 1, 0))
      .filter((found) => found !== undefined);
    expect(wave?.paths).toHaveLength(15);
    expect(wave?.paths.join('').length).toBeLessThan(3_000);
  });
});

describe('events', () => {
  it('leave nothing on a line that a terminal acts on', () => {
    const lines: string[] = [];
    const event = { request: { path: '/\x9b2J\u202e\x7f\u2028' } } as SecurityEvent;
    stdoutSink((line) => void lines.push(line)).write(event);
    expect(lines[0]).toMatch(/^[\x20-\x7e]*$/);
    expect(JSON.parse(lines[0] as string)).toEqual({ pengesa: event });
  });

  it.each([0, Number.NaN, -1, 0.5])('are sent with maxBatch %s', async (maxBatch) => {
    const sent: number[] = [];
    const sink = batchSink('t', async (events) => void sent.push(events.length), { maxBatch });
    sink.write({} as SecurityEvent);
    await sink.flush();
    expect(sent).toEqual([1]);
  });
});

describe('a path pattern', () => {
  it('is spelled as the browser shows it or as it is sent', () => {
    for (const pattern of ['/caf%C3%A9/*', '/café/*'])
      expect(compilePathPattern(pattern)('/café/1')).toBe(true);
    expect(compilePathPattern('/a/%2A')('/a/b')).toBe(false);
  });

  const warningsOf = (config: object) => resolveConfig(config, {}).warnings;

  it.each(['/users/:id', '/users/[id]', '/users/{id}', '/find?q=1'])(
    '%s matches nothing, and startup says so',
    (path) => {
      const [text] = warningsOf({ rateLimits: [{ ...LIMIT, path }] });
      expect(text).toContain('matches no request');
      expect(warningsOf({ rateLimits: [{ ...LIMIT, path: '/users/*' }] })).toEqual([]);
    },
  );

  it('names a key of a limit or of body that means nothing', () => {
    const [limit, body] = warningsOf({
      rateLimits: [{ ...LIMIT, paths: '/login' }],
      body: { maxSize: 1 },
    });
    expect(limit).toContain('"paths", which is ignored: it counts every path');
    expect(body).toContain('"maxSize"');
  });

  it('warns that trustProxy: true lets a client choose the address of a list', () => {
    const restrict = [{ path: '/admin/**', ips: ['10.0.0.1'] }];
    expect(warningsOf({ restrict, trustProxy: true }).join()).toContain('any client can write');
    expect(warningsOf({ allow: [{ ip: '10.0.0.1' }], trustProxy: true })).toHaveLength(1);
    expect(warningsOf({ trustProxy: true })).toEqual([]);
  });
});

it.each<[string, () => unknown, string]>([
  ['throws', () => (undefined as unknown as { id: string }).id, 'threw'],
  ['gives a number', () => 7, 'number'],
  ['is async', async () => Promise.reject(new Error('late')), 'promise'],
])('says once that the key function of a limit %s', async (_what, key, said) => {
  const errors: unknown[] = [];
  const onError = (error: unknown) => void errors.push(error);
  const rateLimits = [{ id: 'by-key', limit: 1, window: '1m', key: key as () => string }];
  const engine = createEngine({ mode: 'block', rateLimits }, { env: {}, sinks: [], onError });
  for (let i = 0; i < 3; i++)
    expect((await engine.inspect({ method: 'GET', url: '/' })).action).toBe('allow');
  expect(errors).toMatchObject([{ code: 'PENGESA_CONFIG' }]);
  expect(String(errors[0])).toContain('by-key');
  expect(String(errors[0])).toContain(said);
});
