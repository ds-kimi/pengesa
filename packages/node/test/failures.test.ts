import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setUser } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';

// count: 'failures' counts only responses of 400 or more: failed logins
// lock a client out, successful ones never count.

let app: TestApp;

beforeAll(async () => {
  app = await startApp(
    {
      mode: 'block',
      rateLimits: [
        { id: 'login', path: '/login', limit: 5, window: '1m', count: 'failures' },
        { id: 'pin', path: '/pin', limit: 2, window: '1m', count: 'failures', key: 'user' },
      ],
    },
    {
      '/login': (req, res) => {
        res.statusCode = param(req.url, 'pw') === 'right' ? 200 : 401;
        res.end();
      },
      '/pin': async (req, res) => {
        await setUser({ id: param(req.url, 'u') });
        res.statusCode = param(req.url, 'pin') === '1234' ? 200 : 403;
        res.end();
      },
    },
  );
});

afterAll(() => app?.server.close());

/** Waits for the `finish` listener, which counts after the client has its answer. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function statuses(paths: string[]): Promise<number[]> {
  const out: number[] = [];
  for (const path of paths) {
    out.push((await app.get(path)).status);
    await settle();
  }
  return out;
}

describe("count: 'failures'", () => {
  it('never counts successful logins', async () => {
    expect(await statuses(Array(8).fill('/login?pw=right'))).toEqual(Array(8).fill(200));
  });

  it('refuses the 6th attempt after 5 failures with 429, and does not count the refusal', async () => {
    const got = await statuses([
      ...Array(5).fill('/login?pw=wrong'),
      '/login?pw=right',
      '/login?pw=right',
    ]);
    expect(got).toEqual([401, 401, 401, 401, 401, 429, 429]);
    const res = await app.get('/login?pw=right');
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('works with key user', async () => {
    expect(await statuses(['/pin?u=a&pin=0', '/pin?u=a&pin=0', '/pin?u=a&pin=1234'])).toEqual([
      403, 403, 429,
    ]);
    expect(await statuses(['/pin?u=b&pin=1234', '/pin?u=b&pin=1234', '/pin?u=b&pin=1234'])).toEqual(
      [200, 200, 200],
    );
  });
});
