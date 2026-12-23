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
  ])('masks a field inside a text that is logged whole: %s', (text) =>
    expect(redactValue('body', '', text)).not.toContain('hunter2'),
  );

  it('masks token shapes inside values', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_value';
    expect(maskSecrets(`a ${jwt} b`)).toBe(`a ${MASK} b`);
    expect(maskSecrets('Bearer abc.def')).toBe(MASK);
    expect(maskSecrets('key sk_live_abcdefgh1234 end')).toBe(`key ${MASK} end`);
    expect(maskSecrets('AKIAABCDEFGHIJKLMNOP')).toBe(MASK);
    expect(maskSecrets("' OR 1=1 --")).toBe("' OR 1=1 --");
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
