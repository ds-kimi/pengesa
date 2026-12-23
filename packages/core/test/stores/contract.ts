import { expect, it } from 'vitest';
import type { RateLimitStore } from '../../src/index.ts';

const W = 60_000;
const T0 = 1_800_000_000_000 - (1_800_000_000_000 % W);

/**
 * What every shared store must do, whatever it talks to. `clock` moves the
 * server's time with the test's, for stores whose server expires keys.
 */
export function storeContract(
  make: () => RateLimitStore,
  clock: (now: number) => void = () => {},
): void {
  it('counts hits in the current window and returns the counts after each', async () => {
    const store = make();
    clock(T0);
    expect(await store.hit('a', W, T0)).toEqual({ windowStart: T0, current: 1, previous: 0 });
    expect(await store.hit('a', W, T0 + 10)).toEqual({ windowStart: T0, current: 2, previous: 0 });
    expect(await store.peek('a', W, T0 + 20)).toEqual({ windowStart: T0, current: 2, previous: 0 });
  });

  it('counts several hits at once', async () => {
    const store = make();
    clock(T0);
    expect((await store.hit('e', W, T0, 20)).current).toBe(20);
    expect((await store.hit('e', W, T0, 1)).current).toBe(21);
  });

  it('carries the last window over as previous, and forgets older ones', async () => {
    const store = make();
    clock(T0);
    await store.hit('b', W, T0);
    await store.hit('b', W, T0);
    clock(T0 + W);
    expect(await store.hit('b', W, T0 + W)).toEqual({
      windowStart: T0 + W,
      current: 1,
      previous: 2,
    });
    clock(T0 + 3 * W);
    expect(await store.hit('b', W, T0 + 3 * W)).toEqual({
      windowStart: T0 + 3 * W,
      current: 1,
      previous: 0,
    });
  });

  it('keeps keys apart and forgets one on reset', async () => {
    const store = make();
    clock(T0);
    await store.hit('c', W, T0);
    await store.hit('d', W, T0);
    await store.reset('c');
    expect((await store.peek('c', W, T0)).current).toBe(0);
    expect((await store.peek('d', W, T0)).current).toBe(1);
    await store.close();
  });
}

export { T0, W };
