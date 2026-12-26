import { describe, expect, it } from 'vitest';
import { compileAllow, createEngine, normalizeRequest, pathReadings } from '../src/index.ts';

// Addresses under which a framework answers with another page than the path says.

const readings = (url: string) =>
  pathReadings(normalizeRequest({ method: 'GET', url, headers: {} }).rawPath);

describe('the readings of a path', () => {
  it.each([
    ['/_next/data/b1/admin/x.json', '/admin/x'],
    ['/_next/data/b1/admin/x.json/', '/admin/x'],
    ['/_next/data/b1//admin/x.json', '/admin/x'],
    ['/_next/data/b1/%61dmin/x.json', '/admin/x'],
    ['/base/_next/data/b1/admin.json', '/base/admin'],
    ['/_next/data/b1/index.json', '/'],
    ['/_next/data/b1/', '/'],
  ])('%s is a page of Next.js', (url, page) => {
    expect(readings(url)).toContain(page);
  });

  it.each(['/_next/data', '/_next/data/b1', '/_next/static/a.json', '/a.json'])(
    '%s is only itself',
    (url) => {
      expect(readings(url)).toEqual([url]);
    },
  );

  it.each(['http://h?/admin/x', 'http://h#/admin/x', 'http://h?a=1/admin/x?b=2'])(
    '%s is `/` to Express and `/admin/x` to Fastify 4',
    (url) => {
      expect(readings(url)).toEqual(['/', '/admin/x']);
    },
  );

  it.each([
    ['/api//../admin/x', '/api/admin/x'],
    ['/api//%2E./admin/x', '/api/admin/x'],
    ['/api/a//..\\..\\admin/x', '/api/admin/x'],
    ['//../api/admin/x', '/api/admin/x'],
  ])('%s is %s to a handler that reads it with `new URL()`', (url, path) => {
    expect(new URL(`http://h${url}`).pathname).toBe(path);
    expect(readings(url)).toContain(path);
  });

  it('a path is read the same after another one', () => {
    const first = readings('/a\\b;c');
    expect(first).toEqual(expect.arrayContaining(['/a/b;c', '/a\ue000b;c', '/a/b']));
    expect(readings('/other')).toEqual(['/other']);
    expect(readings('/a\\b;c')).toEqual(first);
    expect(readings('/a\\b')).toEqual(expect.arrayContaining(['/a/b', '/a\ue000b']));
  });

  it('`*admin/x` is `/admin/x` to Fastify 4', () => {
    expect(readings('*admin/x')).toEqual(expect.arrayContaining(['/*admin/x', '/admin/x']));
    expect(readings('*')).toEqual(['/*']);
  });
});

it.each(['/_next/data/b1/admin/x.json', 'http://h?/admin/x', '*admin/x', '/a/..//../admin/x'])(
  'applies `restrict` to %s, and no `allow` of the page',
  async (url) => {
    const engine = createEngine(
      {
        mode: 'block',
        restrict: [{ path: '/admin/**', ips: ['10.0.0.0/8'] }],
        allow: [{ path: '/admin/**' }],
      },
      { sinks: [] },
    );
    const asked = (ip: string) =>
      engine.inspect({ method: 'GET', url, headers: {}, platformIp: ip });
    expect((await asked('192.0.2.1')).blockedBy?.ruleId).toBe('ip.restrict');
    expect((await asked('10.0.0.1')).action).toBe('allow');
  },
);

it.each([
  ['/health', true],
  ['/health/', true],
  ['/%68ealth', false],
  ['/%2568ealth', false],
  ['//health', false],
  ['/health//', false],
  ['/caf%C3%A9', true],
  ['/a%20b', true],
  ['/100%25', true],
  ['/hooks/%7Eann/x%2Fy', true],
])('the entry of a route opens %s: %s', (path, open) => {
  const allow = ['/health', '/café', '/a b', '/100%', '/hooks/**'].map((entry) => ({
    path: entry,
  }));
  const request = { ...normalizeRequest({ method: 'GET', url: '/' }), rawPath: path };
  expect(compileAllow(allow)(request, null) === 'all').toBe(open);
});
