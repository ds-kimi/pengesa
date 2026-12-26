import { execSync } from 'node:child_process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isBlockedError, setUser } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';

// setUser names the user of a request: events carry its id, deny.users
// refuses it, and rate limits keyed by user count it.

let app: TestApp;
const outcomes: string[] = [];

beforeAll(async () => {
  app = await startApp(
    {
      mode: 'block',
      rules: { 'shell.sink': 'block' },
      deny: { users: ['banned'] },
      rateLimits: [
        { id: 'per-user', path: '/limited', limit: 1, window: '1m', key: 'user' },
        { id: 'twice', path: '/twice', limit: 2, window: '1m', key: 'user' },
      ],
    },
    {
      '/login': async (req, res) => {
        try {
          await setUser({ id: param(req.url, 'u') });
          res.end('ok');
        } catch (error) {
          outcomes.push(isBlockedError(error) ? 'blocked' : 'other');
        }
      },
      '/limited': async (req, res) => {
        await setUser({ id: param(req.url, 'u') });
        res.end('ok');
      },
      '/twice': async (req, res) => {
        void setUser({ id: param(req.url, 'u') });
        await setUser({ id: param(req.url, 'u') });
        res.end('ok');
      },
      '/later': (req, res) => {
        try {
          void setUser({ id: param(req.url, 'u') });
        } catch {
          // The 403 is out; the handler still reaches its sink.
        }
        try {
          execSync(`echo ${param(req.url, 'v')}`);
        } catch (error) {
          outcomes.push(isBlockedError(error) ? 'sink blocked' : 'other');
        }
        res.end('done');
      },
    },
  );
});

afterAll(() => app?.server.close());
beforeEach(() => {
  app.events.length = 0;
  outcomes.length = 0;
});

describe('setUser', () => {
  it('lets a known user through and puts only its id on events', async () => {
    expect((await app.get('/login?u=alice')).status).toBe(200);
    const res = await app.get('/later?u=alice&v=x;id');
    expect(res.status).toBe(403);
    expect(app.events.at(-1)?.user).toEqual({ id: 'alice' });
  });

  it('refuses a user on deny.users when setUser names it', async () => {
    const res = await app.get('/login?u=banned');
    expect(res.status).toBe(403);
    expect(outcomes).toEqual(['blocked']);
    expect(app.events).toHaveLength(1);
    expect(app.events[0]).toMatchObject({ user: { id: 'banned' }, type: 'block' });
    expect(app.events[0]?.findings[0]?.ruleId).toBe('user.deny');
  });

  it('refuses the denied user again at a later sink, with no second event', async () => {
    expect((await app.get('/later?u=banned&v=hello')).status).toBe(403);
    expect(outcomes).toEqual(['sink blocked']);
    expect(app.events).toHaveLength(1);
  });

  it('counts a user key per user, whatever the address', async () => {
    expect((await app.get('/limited?u=bob')).status).toBe(200);
    const res = await app.get('/limited?u=bob');
    expect(res.status).toBe(429);
    expect(res.headers.get('ratelimit-policy')).toBe('1;w=60');
    expect(app.events.at(-1)).toMatchObject({ user: { id: 'bob' } });
    expect((await app.get('/limited?u=carol')).status).toBe(200);
  });

  it('counts a request once, however often it names its user', async () => {
    expect((await app.get('/twice?u=dan')).status).toBe(200);
    expect((await app.get('/twice?u=dan')).status).toBe(200);
    expect((await app.get('/twice?u=dan')).status).toBe(429);
  });

  it('counts nothing at the request layer for a user key', async () => {
    for (let i = 0; i < 3; i++) expect((await app.get('/limited')).status).toBe(200);
  });

  it('does nothing outside a request', async () => {
    await expect(setUser({ id: 'banned' })).resolves.toBeUndefined();
  });
});
