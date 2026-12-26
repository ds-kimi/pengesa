import type { RateLimitStore } from '@pengesa/core';
import Database from 'better-sqlite3';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardAction, guardRoute, isBlockedError, register } from '../src/index.ts';
import { nameSchema } from './support/schema.ts';

// What a client, a store or Next itself can do to a guard, on a server whose
// dispatch is not hooked.

const ATTACK = "x' OR '1'='1";
const errors: unknown[] = [];
let db: Database.Database;
const find = (name: unknown) =>
  db.prepare(`SELECT name FROM users WHERE name = '${String(name)}'`).all();

beforeAll(() => {
  register(
    { mode: 'block', rules: { 'sqli.sink': 'block', 'sqli.request': 'off' }, trustProxy: true },
    {
      log: false,
      hooks: { dispatch: false, childProcess: false, outbound: false, fs: false },
      sinks: [],
      onError: (error) => void errors.push(error),
    },
  );
  db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ada')");
});
beforeEach(() => {
  errors.length = 0;
});

const form = (name: string, ...values: string[]) => {
  const data = new FormData();
  for (const value of values) data.append(name, value);
  return data;
};
const itself: { self?: unknown } = {};
itself.self = itself;
let deep: unknown = ATTACK;
for (let i = 0; i < 20_000; i++) deep = [deep];
// Two references a level: 2^60 objects for whoever writes them all out.
let many: unknown = ['x'];
for (let i = 0; i < 60; i++) many = [many, many];

describe('the arguments of an action', () => {
  it.each<[string, unknown[]]>([
    ['next to a BigInt', [{ name: ATTACK }, 1n]],
    ['next to an object that holds itself', [{ name: ATTACK }, itself]],
    ['after an object repeated without end', [many, ATTACK]],
    ['in a Map', [new Map([['name', ATTACK]])]],
    ['in a Set', [new Set([ATTACK])]],
    ['in binary data', [new TextEncoder().encode(ATTACK)]],
    ['in a form inside an object', [{ form: form('name', ATTACK) }]],
    ['in a field named __proto__', [form('__proto__', ATTACK)]],
    ['in the second of two such fields', [form('__proto__', 'a', ATTACK)]],
    ['20,000 lists deep', [deep]],
    ['next to a server action named toJSON', [{ name: ATTACK, toJSON: async () => 1 }]],
  ])('an attack %s is found', async (_name, args) => {
    const error = await guardAction(async () => find(ATTACK))(...args).catch((e: unknown) => e);
    expect(isBlockedError(error)).toBe(true);
  });

  it('a field named like a property of every object is a plain field', async () => {
    const read = guardAction(async (input) => input);
    expect(await read(form('constructor', 'x'))).toEqual({ constructor: 'x' });
  });
});

function post(body: string, type: string, path = '/r'): Request {
  const headers = { 'content-type': type, host: 'app.test', 'x-forwarded-for': '192.0.2.9' };
  return new Request(`http://app.test${path}`, { method: 'POST', headers, body });
}

describe('the body a schema reads', () => {
  const route = guardRoute(async (_r, _c, input) => Response.json(input), { schema: nameSchema });
  const status = async (request: Request) => ((await route(request, {})) as Response).status;

  it('is the body, however its type is written', async () => {
    expect(await status(post('{"name":1}', 'Application/JSON', '/r?name=ada'))).toBe(400);
    expect(await status(post('{"name":"ada"}', 'Application/JSON'))).toBe(200);
  });

  it('is the query when a GET has a JSON type and no body', async () => {
    const get = (path: string) =>
      new Request(`http://app.test${path}`, { headers: { 'content-type': 'application/json' } });
    expect(await status(get('/r?name=ada'))).toBe(200);
    expect(await status(get('/r'))).toBe(400);
  });

  it('is refused with 400 when it is broken, not with a crash', async () => {
    expect(await status(post('{"name":', 'application/json'))).toBe(400);
    expect(await status(post('x', 'multipart/form-data; boundary=b'))).toBe(400);
  });
});

// arktype makes a schema that can be called, as `guardAction(action)` takes its action.
const callable = Object.assign((value: unknown) => value, nameSchema);

it('takes a schema that is a function for a schema, not for the action', async () => {
  let signedIn = false;
  const greet = guardAction(callable, async ({ name }) => `hello ${name}`, {
    auth: () => signedIn,
  });
  await expect(greet({ name: 'ada' })).rejects.toMatchObject({ code: 'PENGESA_UNAUTHORIZED' });
  signedIn = true;
  expect(await greet({ name: 'ada' })).toBe('hello ada');
  await expect(greet({ name: 1 })).rejects.toMatchObject({ code: 'PENGESA_INVALID_INPUT' });
});

describe('the rate limit of a guard', () => {
  it('counting failures: a page of another site cannot lock its visitor out', async () => {
    const rateLimit = { limit: 2, window: '1m', count: 'failures' as const };
    const ok = async () => new Response('ok');
    const route = guardRoute(ok, { rateLimit });
    const from = async (origin: string) => {
      const headers = { host: 'app.test', origin, 'x-forwarded-for': '192.0.2.44' };
      const request = new Request('http://app.test/sign-in', { method: 'POST', headers });
      return ((await route(request, {})) as Response).status;
    };
    const evil = 'https://evil.test';
    expect([await from(evil), await from(evil), await from(evil)]).toEqual([403, 403, 403]);
    expect(await from('http://app.test')).toBe(200);
  });

  const down = async () => {
    throw new Error('store down');
  };
  const store: RateLimitStore = { hit: down, peek: down, reset: down, close: down };

  it.each(['all', 'failures'] as const)('counting %s: a store that is down', async (count) => {
    const answer = async () => new Response('no', { status: 401 });
    const route = guardRoute(answer, { rateLimit: { limit: 1, window: '1m', store, count } });
    expect(((await route(post('x', 'text/plain'), {})) as Response).status).toBe(401);
    expect(errors[0]).toEqual(new Error('store down'));
  });

  it('does not count a sign-in that ends in `redirect()` as a failure', async () => {
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;replace;/home;307;',
    });
    const signIn = guardRoute(() => Promise.reject(redirect), {
      rateLimit: { limit: 1, window: '1m', count: 'failures' },
    });
    for (let i = 0; i < 3; i++)
      await expect(signIn(post('x', 'text/plain'), {})).rejects.toBe(redirect);
  });
});

describe('guardRoute behind a proxy that writes the port', () => {
  const route = guardRoute(async () => new Response('ok'));
  const from = async (origin: string, host: string) => {
    const headers = { origin, 'x-forwarded-host': host };
    return (await route(new Request('https://a.example/x', { method: 'POST', headers }), {}))
      .status;
  };

  it('takes the default port of the scheme for the same site', async () => {
    expect(await from('https://a.example', 'a.example:443')).toBe(200);
    expect(await from('http://a.example', 'a.example:80')).toBe(200);
  });

  it('still refuses another port and another site', async () => {
    expect(await from('https://a.example', 'a.example:8443')).toBe(403);
    expect(await from('https://evil.example', 'a.example:443')).toBe(403);
    expect(await from('null', 'a.example:443')).toBe(403);
  });
});
