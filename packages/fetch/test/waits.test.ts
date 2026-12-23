import {
  createEngine,
  type EngineOptions,
  type PengesaConfig,
  type RateLimitStore,
} from '@pengesa/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A store or a sink that accepts the call and never answers must not hold
// the request. Here because the tests of core have no timers to turn.

const LIMIT = { id: 'all', limit: 5, window: '1m' };
const never = () => new Promise<never>(() => {});
const request = { method: 'GET', url: '/', socketIp: '203.0.113.5' };

describe('something that never answers', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const decisionOf = async (config: PengesaConfig, options: EngineOptions) => {
    const errors: unknown[] = [];
    const onError = (error: unknown) => void errors.push(error);
    const engine = createEngine(config, { env: {}, sinks: [], onError, ...options });
    const decision = engine.inspect(request);
    await vi.advanceTimersByTimeAsync(2_500);
    return { decision: await decision, errors };
  };

  it('a store lets the request go on, uncounted', async () => {
    const store: RateLimitStore = { hit: never, peek: never, reset: never, close: never };
    const { decision, errors } = await decisionOf({ rateLimits: [LIMIT] }, { store });
    expect(decision.action).toBe('allow');
    expect(errors).toMatchObject([{ code: 'PENGESA_STORE' }]);
  });

  it('a store is left alone for a while, then asked again', async () => {
    let answers = false;
    const counts = { current: 9, previous: 0, windowStart: Date.now() };
    const hit = vi.fn(() => (answers ? Promise.resolve(counts) : never()));
    const store: RateLimitStore = { hit, peek: never, reset: never, close: never };
    const errors: unknown[] = [];
    const engine = createEngine(
      { mode: 'block', rateLimits: [LIMIT] },
      { env: {}, sinks: [], store, onError: (error) => void errors.push(error) },
    );
    const waited = async () => {
      const decision = engine.inspect(request);
      await vi.advanceTimersByTimeAsync(2_500);
      return { action: (await decision).action, asked: hit.mock.calls.length };
    };
    for (let i = 1; i <= 3; i++) expect(await waited()).toMatchObject({ asked: i });
    // No timer is turned here: the answer must not wait for the store.
    expect((await engine.inspect(request)).action).toBe('allow');
    expect(hit).toHaveBeenCalledTimes(3);
    expect(errors).toHaveLength(4);
    answers = true;
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await engine.inspect(request)).action).toBe('block');
    expect((await engine.inspect(request)).action).toBe('block');
  });

  it('a sink lets the flagged request go on', async () => {
    const config = { deny: { ips: [request.socketIp] } };
    const { decision, errors } = await decisionOf(config, {
      sinks: [{ name: 'stuck', write: never }],
    });
    expect(decision.action).toBe('flag');
    expect(errors).toMatchObject([
      { code: 'PENGESA_SINK', message: expect.stringContaining('stuck') },
    ]);
  });
});
