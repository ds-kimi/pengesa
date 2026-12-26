import { describe, expect, it } from 'vitest';
import {
  blockedResponse,
  createEngine,
  type Detector,
  defineDetector,
  neverFromClient,
  type SecurityEvent,
  sequence,
  trap,
} from '../src/index.ts';

// What a client, or a function of the application, can do to a detector:
// take its find away, hold the process, or end it.

function start(detector: Detector, onError?: (error: unknown) => void) {
  const events: SecurityEvent[] = [];
  const errors: string[] = [];
  const engine = createEngine(
    { rules: { [detector.id]: 'block' } },
    {
      env: {},
      detectors: [detector],
      sinks: [{ name: 'test', write: (event) => void events.push(event) }],
      onError: onError ?? ((error) => errors.push((error as Error).message)),
    },
  );
  const send = (body: string, type = 'application/json') =>
    engine.inspect({
      method: 'POST',
      url: '/x',
      headers: { 'content-type': type },
      body,
      socketIp: '203.0.113.5',
    });
  return { send, events, errors };
}

/**
 * What an async function gives when it is compiled for an old target: a
 * promise, and no `AsyncFunction`. Notes whether somebody handles that it
 * rejects: in Node a rejection nobody handles ends the process.
 */
function rejecting() {
  const promise = { handled: false };
  Reflect.set(promise, 'then', (_: unknown, no?: unknown) => {
    promise.handled = typeof no === 'function';
  });
  return { promise, give: (() => promise) as never };
}

describe('a find whose value the client chose', () => {
  const role = defineDetector({
    id: 'app.role',
    on: 'request',
    why: 'test',
    check: ({ request }) => {
      const sent = (request.body as { role?: string } | undefined)?.role;
      return sent === undefined ? undefined : { reason: 'a role was sent', value: sent };
    },
  });
  const deep = `{"role":${'['.repeat(20_000)}${']'.repeat(20_000)}}`;

  it.each([
    ['a text', '{"role":"admin"}'],
    ['an object without a text', '{"role":{"toString":1,"valueOf":1}}'],
    ['a list too deep to print', deep],
  ])('blocks for %s', async (_, body) => {
    const { send, errors } = start(role);
    expect((await send(body)).action).toBe('block');
    expect(errors).toEqual([]);
  });

  it('blocks when the check hands over the fields of a form', async () => {
    const check = ({ request }: { request: { body: unknown } }) => ({
      reason: 'a form was sent',
      value: request.body as string,
    });
    const { send } = start(defineDetector({ id: 'app.form', on: 'request', why: 'test', check }));
    expect((await send('a=1', 'application/x-www-form-urlencoded')).action).toBe('block');
  });
});

describe('sequence', () => {
  it('reads the name of a field in a time that grows with its length', async () => {
    const options = { id: 'app.s', routes: ['/x'], limit: 1, window: '1m' } as const;
    const { send } = start(sequence({ ...options, key: 'body.coupon' }));
    const started = performance.now();
    await send(JSON.stringify({ [`coupon${'[]'.repeat(100_000)}x`]: 1 }));
    // 55 seconds before; the rest of the request takes a part of one.
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it('says that an async key counts nothing', async () => {
    const options = { id: 'app.s', routes: ['/x'], limit: 1, window: '1m' } as const;
    const { promise, give } = rejecting();
    const { send, errors } = start(sequence({ ...options, key: give }));
    await send('{}');
    expect(promise.handled).toBe(true);
    expect(errors).toEqual([expect.stringContaining('key gave a promise')]);
  });
});

describe('a secret the client sent', () => {
  it.each([
    neverFromClient({ id: 'app.n', routes: ['/x'], fields: ['passwordHash'] }),
    trap({ id: 'app.t', fields: ['passwordHash'] }),
  ])('is not in the event: $id', async (detector) => {
    const { send, events } = start(detector);
    await send('{"user":{"passwordHash":"hunter2"}}');
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain('hunter2');
  });
});

describe('an async function where nothing waits', () => {
  it('does not end the process as a check, nor as onError', async () => {
    const check = rejecting();
    const report = rejecting();
    const detector = { id: 'app.a', on: 'request', why: 'test', check: check.give } as Detector;
    const { send, errors } = start(detector);
    await send('{}');
    expect(check.promise.handled).toBe(true);
    expect(errors).toEqual([expect.stringContaining('returned a promise')]);
    await start(detector, report.give).send('{}');
    expect(report.promise.handled).toBe(true);
  });

  it('does not end the process as blockResponse, and is told once', () => {
    const said: unknown[] = [];
    const { error } = console;
    console.error = (text) => void said.push(text);
    const { promise, give } = rejecting();
    const request = { path: '/', headers: new Map<string, string>(), ruleId: 'x' };
    const answers = [blockedResponse(request, give), blockedResponse(request, give)];
    console.error = error;
    expect(answers.map(({ status }) => status)).toEqual([403, 403]);
    expect(promise.handled).toBe(true);
    expect(said).toEqual([expect.stringContaining('blockResponse gave a promise')]);
  });
});

describe('a field behind thousands of others', () => {
  const FORM = 'application/x-www-form-urlencoded';
  const part = (name: string, value: string) =>
    `--b
content-disposition: form-data; name="${name}"

${value}
`;
  const detectors = [
    neverFromClient({ id: 'app.role', routes: ['/x'], fields: ['role'], why: 'test' }),
    trap({ id: 'app.role', fields: ['role'], why: 'test' }),
    sequence({
      id: 'app.role',
      routes: ['/x'],
      key: 'body.role',
      limit: 1,
      window: '1m',
      why: 'test',
    }),
  ];

  // Fastify, Hono and `request.formData()` take a form of any length.
  it.each(detectors)('is seen in a form of either kind', async (detector) => {
    for (const [type, body] of [
      [FORM, (value: string) => `${'a=1&'.repeat(3_000)}r%6Fle=${value}`],
      [
        'multipart/form-data; boundary=b',
        (value: string) => `${part('a', '1').repeat(3_000)}${part('role', value)}--b--
`,
      ],
    ] as const) {
      const { send } = start(detector);
      await send(body('first'), type);
      expect((await send(body('second'), type)).action, type).toBe('block');
    }
  });

  it('costs no more than the form is long', async () => {
    const { send } = start(detectors[0] as Detector);
    for (const unit of ['%=%&', '%41=%&', 'a[b=c]=%&', '&', 'role[=%&']) {
      const began = performance.now();
      await send(unit.repeat(1e6 / unit.length), FORM);
      expect(performance.now() - began, unit).toBeLessThan(1_500);
    }
  });
});
