import { describe, expect, it } from 'vitest';
import {
  createEngine,
  type Detector,
  defineDetector,
  type SecurityEvent,
  sequence,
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
});
