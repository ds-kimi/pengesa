import { describe, expect, it } from 'vitest';
import {
  createEvent,
  EVENT_SCHEMA,
  emitEvent,
  MASK,
  maskSecrets,
  normalizeRequest,
  redactValue,
  type SecurityEvent,
  stdoutSink,
  truncate,
} from '../src/index.ts';

describe('redaction', () => {
  it('masks credential fields and cookies entirely', () => {
    for (const key of [
      'password',
      'user.passwd',
      'api_key',
      'X-Auth-Token',
      'session_id',
      'card_number',
      'pin',
      'pwd',
      'credentials',
    ]) {
      expect(redactValue('body', key, 'hunter2')).toBe(MASK);
    }
    expect(redactValue('cookie', 'theme', 'dark')).toBe(MASK);
    expect(redactValue('query', 'q', 'shoes')).toBe('shoes');
  });

  it.each([
    'user[password]=hunter2&q=1',
    "/login?user%5Bpassword%5D=hunter2&q='",
    '{"password":"hunter2"}',
    'note="x&password=hunter2"',
    '{"user":{"password":"hunter2"}}',
    'error: password=hunter2',
    'https://example.com/?token=hunter2',
    String.raw`note=\"x&password=hunter2`,
    String.raw`{"a":"{\"note\":\"x&password=hunter2`,
  ])('masks a field inside a text that is logged whole: %s', (text) =>
    expect(redactValue('body', '', text)).not.toContain('hunter2'),
  );

  it('masks a field of JSON that is a text in other JSON, and leaves the rest', () => {
    let text = JSON.stringify({ user: 'ann', password: 'x", \\hunter2, {y', q: "' OR 1=1" });
    for (let depth = 0; depth < 3; depth++) {
      text = depth % 2 ? JSON.stringify(text) : JSON.stringify({ note: text });
      const shown = redactValue('body', 'payload', text);
      expect(shown).not.toMatch(/hunter2|y\\*"/);
      expect(shown).toContain('ann');
      expect(shown).toContain("' OR 1=1");
    }
  });

  it('masks a hostile text in little time', () => {
    for (const unit of [
      'a:\\"',
      'a:"b:\\"c:\\\\\\"',
      '\\',
      'a\\":\\"',
      'a:"\\"',
      'a=',
      'token:\\"',
      'token=',
    ]) {
      const began = performance.now();
      redactValue('body', 'payload', unit.repeat(4_096 / unit.length));
      expect(performance.now() - began, unit).toBeLessThan(200);
    }
  });

  it('masks token shapes inside values', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_value';
    expect(maskSecrets(`a ${jwt} b`)).toBe(`a ${MASK} b`);
    expect(maskSecrets('Bearer abc.def')).toBe(MASK);
    expect(maskSecrets('key sk_live_abcdefgh1234 end')).toBe(`key ${MASK} end`);
    expect(maskSecrets('AKIAABCDEFGHIJKLMNOP')).toBe(MASK);
    expect(maskSecrets("' OR 1=1 --")).toBe("' OR 1=1 --");
  });

  it('masks the login of an address, and keeps its host', () => {
    expect(maskSecrets('http://bob:hun@ter2@10.0.0.1/a')).toBe(`http://${MASK}@10.0.0.1/a`);
    expect(maskSecrets('https://a.example/x?b=c:d@e')).toBe('https://a.example/x?b=c:d@e');
  });

  it('finds a token wherever it stands, in a time that grows with the text', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig';
    for (const before of ['x-', 'examples.long-name.', 'a.b.', 'eyJ-', '/'])
      expect(maskSecrets(`${before}${jwt}`)).not.toContain('eyJzdWIi');
    const started = performance.now();
    maskSecrets('eyJ-'.repeat(20_000));
    // Five seconds before.
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('leaves the shape of a query as it is, to be pasted into a detector', () => {
    const shape = 'select "id" from "posts" where "author" = ? and token in (?) and (auth = ?)';
    expect(redactValue(undefined, undefined, shape)).toBe(shape);
    const query = `where author = 'ann' and token = 'x?' and session=?a`;
    const masked = `where author = ${MASK} and token = ${MASK} and session=${MASK}`;
    expect(redactValue(undefined, undefined, query)).toBe(masked);
  });

  it('tells a column in brackets, as SQL Server writes it, from a form field in brackets', () => {
    const shape = 'select [id] from [posts] where [author] = ? and [token] in (?) and [auth] = (?)';
    expect(redactValue(undefined, undefined, shape)).toBe(shape);
    const sent = 'user[password]=?hunter2&user%5btoken%5d=(?)x&q=1';
    const masked = `user[password]=${MASK}&user%5btoken%5d=${MASK}&q=1`;
    expect(redactValue(undefined, undefined, sent)).toBe(masked);
  });

  it('truncates long values', () => {
    expect(truncate('x'.repeat(250))).toBe(`${'x'.repeat(200)}…[+50]`);
    expect(truncate('short')).toBe('short');
  });
});

describe('createEvent', () => {
  const req = normalizeRequest({
    method: 'POST',
    url: '/login/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef?q=1',
    headers: { 'user-agent': 'curl/8' },
  });

  it('builds a versioned, redacted event', () => {
    const event = createEvent(
      {
        action: 'block',
        ip: '1.2.3.4',
        timedOut: true,
        findings: [
          {
            ruleId: 'r',
            level: 'stable',
            action: 'block',
            wouldBlock: true,
            reason: 'bad',
            source: 'body',
            key: 'password',
            value: 'secret',
          },
          { ruleId: 's', level: 'preview', action: 'flag', wouldBlock: false, reason: 'meh' },
        ],
      },
      req,
      'block',
      new Date(0),
    );
    expect(event).toMatchObject({
      schema: EVENT_SCHEMA,
      time: '1970-01-01T00:00:00.000Z',
      type: 'block',
      request: { method: 'POST', path: `/login/${MASK}`, ip: '1.2.3.4', userAgent: 'curl/8' },
      timedOut: true,
    });
    expect(event.findings[0]?.value).toBe(MASK);
    expect(event.findings[1]).not.toHaveProperty('value');
  });

  it('masks a secret in a name, in a path and in an error', () => {
    const finding = { ruleId: 'r', level: 'preview', action: 'flag', wouldBlock: false } as const;
    const key = '{"password":"hunter2","q":"x';
    const sent = { method: 'GET', url: '/a;jsessionid=hunter2/b' };
    const event = createEvent(
      { action: 'flag', findings: [{ ...finding, reason: 'r', key }], error: 'x token=hunter2' },
      normalizeRequest(sent),
      'monitor',
    );
    expect(JSON.stringify(event)).not.toContain('hunter2');
    expect(event.request.path).toBe(`/a;jsessionid=${MASK}/b`);
  });

  it('leaves an action in a path, which an allow entry is made from', () => {
    const request = normalizeRequest({ method: 'POST', url: '/v1/tokens:revoke' });
    const event = createEvent({ action: 'flag', findings: [] }, request, 'monitor');
    expect(event.request.path).toBe('/v1/tokens:revoke');
  });

  it('types errors and flags', () => {
    expect(createEvent({ action: 'allow', findings: [], error: 'x' }, req, 'monitor').type).toBe(
      'error',
    );
    expect(createEvent({ action: 'flag', findings: [] }, req, 'monitor').type).toBe('flag');
  });
});

describe('sinks', () => {
  const event = createEvent(
    { action: 'flag', findings: [] },
    normalizeRequest({ method: 'GET', url: '/' }),
    'monitor',
  );

  it('writes one JSON line on stdout', () => {
    const lines: string[] = [];
    stdoutSink((line) => lines.push(line)).write(event);
    expect(JSON.parse(lines[0] as string)).toEqual({ pengesa: event });
  });

  it('isolates failing sinks', async () => {
    const seen: SecurityEvent[] = [];
    const errors: string[] = [];
    await emitEvent(
      [
        {
          name: 'throws',
          write: () => {
            throw new Error('x');
          },
        },
        { name: 'rejects', write: async () => Promise.reject(new Error('y')) },
        { name: 'ok', write: (e) => void seen.push(e) },
      ],
      event,
      (name) => errors.push(name),
    );
    expect(seen).toEqual([event]);
    expect(errors).toEqual(['throws', 'rejects']);
    await emitEvent(
      [
        {
          name: 'throws',
          write: () => {
            throw new Error('x');
          },
        },
      ],
      event,
    );
  });
});
