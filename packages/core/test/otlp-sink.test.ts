import { describe, expect, it } from 'vitest';
import { EVENT_SCHEMA, otlpSink, type SecurityEvent, type WebhookFetch } from '../src/index.ts';

function event(type: SecurityEvent['type']): SecurityEvent {
  return {
    schema: EVENT_SCHEMA,
    engine: '0.0.0',
    time: '2026-12-19T10:00:00.000Z',
    type,
    mode: 'block',
    request: { method: 'GET', path: '/a', ip: '203.0.113.7' },
    user: { id: 'u1' },
    findings: [
      {
        ruleId: 'sqli.sink',
        level: 'stable',
        action: type === 'block' ? 'block' : 'flag',
        wouldBlock: true,
        reason: 'changed',
      },
    ],
  };
}

type Attr = { key: string; value: Record<string, unknown> };
type Rec = {
  severityText: string;
  severityNumber: number;
  timeUnixNano: string;
  attributes: Attr[];
  body: { stringValue: string };
};
type Logs = {
  resourceLogs: {
    resource: { attributes: Attr[] };
    scopeLogs: { scope: { name: string }; logRecords: Rec[] }[];
  }[];
};

function collector(status = 200) {
  const got: { path: string; type: string | undefined; body: Logs }[] = [];
  const fetch: WebhookFetch = async (url, init) => {
    got.push({
      path: new URL(url).pathname,
      type: init.headers['content-type'],
      body: JSON.parse(init.body),
    });
    return { ok: status < 300, status };
  };
  return { got, fetch, url: 'http://127.0.0.1:4318' };
}

describe('otlpSink', () => {
  it('posts OTLP/HTTP JSON log records in one batch', async () => {
    const c = collector();
    const sink = otlpSink({
      url: c.url,
      fetch: c.fetch,
      resource: { 'deployment.environment': 'prod' },
    });
    sink.write(event('block'));
    sink.write(event('flag'));
    await sink.flush();
    expect(c.got).toHaveLength(1);
    expect(c.got[0]?.path).toBe('/v1/logs');
    expect(c.got[0]?.type).toBe('application/json');
    const rl = c.got[0]?.body.resourceLogs[0];
    if (!rl) throw new Error('no logs');
    expect(rl.resource.attributes).toContainEqual({
      key: 'service.name',
      value: { stringValue: 'pengesa' },
    });
    expect(rl.resource.attributes).toContainEqual({
      key: 'deployment.environment',
      value: { stringValue: 'prod' },
    });
    const logs = rl.scopeLogs[0];
    const [warn, info] = logs?.logRecords ?? [];
    if (!warn || !info) throw new Error('no records');
    expect(logs?.scope.name).toBe('pengesa');
    expect(warn.severityText).toBe('WARN');
    expect(warn.severityNumber).toBe(13);
    expect(info.severityText).toBe('INFO');
    expect(warn.timeUnixNano).toBe('1797674400000000000');
    expect(warn.attributes).toContainEqual({ key: 'enduser.id', value: { stringValue: 'u1' } });
    expect(warn.attributes).toContainEqual({
      key: 'client.address',
      value: { stringValue: '203.0.113.7' },
    });
    expect(warn.body.stringValue).toContain('sqli.sink');
  });

  it('keeps a full logs url and reports a failed send without throwing', async () => {
    const c = collector(503);
    const errors: unknown[] = [];
    const sink = otlpSink({
      url: `${c.url}/v1/logs`,
      fetch: c.fetch,
      onError: (e) => errors.push(e),
    });
    sink.write(event('flag'));
    await sink.flush();
    expect(c.got[0]?.path).toBe('/v1/logs');
    expect(String(errors[0])).toContain('otlp');
  });

  it('refuses a url that is not http(s)', () => {
    expect(() => otlpSink({ url: 'ftp://x' })).toThrow(/http/);
    expect(() => otlpSink({ url: undefined as never })).toThrow(/must start with http/);
  });
});
