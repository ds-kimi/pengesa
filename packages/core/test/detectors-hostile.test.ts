import { describe, expect, it } from 'vitest';
import {
  createEngine,
  type Detector,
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
