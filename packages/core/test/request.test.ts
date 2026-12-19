import { describe, expect, it } from 'vitest';
import {
  bodyValues,
  canonicalPath,
  checkPathPattern,
  compilePathPattern,
  isTextual,
  normalizeRequest,
  parseCookies,
  parseMultipart,
  splitTarget,
} from '../src/index.ts';

describe('paths', () => {
  it('canonicalises encoded traversal', () => {
    expect(canonicalPath('/public/..%2fadmin')).toBe('/admin');
    expect(canonicalPath('/a/%252e%252e/b')).toBe('/b');
    expect(canonicalPath('//a\\b/./c/')).toBe('/a/b/c/');
    expect(canonicalPath('/../../etc')).toBe('/etc');
  });

  it('matches patterns', () => {
    const one = compilePathPattern('/users/*');
    expect(one('/users/42')).toBe(true);
    expect(one('/users/42/x')).toBe(false);
    const deep = compilePathPattern('/api/**');
    expect(['/api', '/api/', '/api/a/b'].map(deep)).toEqual([true, true, true]);
    expect(deep('/apix')).toBe(false);
    expect(compilePathPattern('/login/')('/login')).toBe(true);
  });

  it('validates patterns', () => {
    expect(checkPathPattern('/a/**')).toBeUndefined();
    expect(checkPathPattern('a')).toMatch(/start/);
    expect(checkPathPattern('/**/a')).toMatch(/last/);
    expect(checkPathPattern('/a*')).toMatch(/whole/);
  });
});

describe('targets and headers', () => {
  it('splits absolute and origin-form targets', () => {
    expect(splitTarget('https://x.test/a?b=1#h')).toEqual({ rawPath: '/a', rawQuery: 'b=1' });
    expect(splitTarget('https://x.test?q')).toEqual({ rawPath: '/', rawQuery: 'q' });
    expect(splitTarget('a/b')).toEqual({ rawPath: '/a/b', rawQuery: '' });
  });

  it('parses cookies', () => {
    expect(parseCookies('a=1; b="x%20y"; bad; =v')).toEqual([
      ['a', '1'],
      ['b', 'x y'],
    ]);
  });

  it('reads every header shape', () => {
    const fromRecord = normalizeRequest({
      method: 'get',
      url: '/',
      headers: { 'X-A': ['1', '2'], b: undefined },
    });
    expect(fromRecord.headers.get('x-a')).toBe('1, 2');
    const fromPairs = normalizeRequest({
      method: 'GET',
      url: '/',
      headers: [
        ['Cookie', 'a=1'],
        ['cookie', 'b=2'],
      ],
    });
    expect(fromPairs.cookies).toEqual([
      ['a', '1'],
      ['b', '2'],
    ]);
    const fromHeaders = normalizeRequest({
      method: 'GET',
      url: '/',
      headers: new Headers({ 'X-B': 'y' }),
    });
    expect(fromHeaders.headers.get('x-b')).toBe('y');
  });
});

describe('bodies', () => {
  it('knows textual content types', () => {
    expect(isTextual('application/json; charset=utf-8')).toBe(true);
    expect(isTextual('application/vnd.api+json')).toBe(true);
    expect(isTextual('image/png')).toBe(false);
  });

  it('flattens JSON with keys as values', () => {
    const values = bodyValues(
      '{"user":{"tags":["a",1,true,null]},"$where":"x"}',
      'application/json',
    );
    expect(values).toContainEqual({ source: 'body', key: 'user.tags.0', value: 'a' });
    expect(values).toContainEqual({ source: 'body', key: 'user.tags.1', value: '1' });
    expect(values).toContainEqual({ source: 'body', key: '$where', value: '$where', isKey: true });
  });

  it('keeps an unparseable body as one raw value', () => {
    expect(bodyValues('{bad', 'application/json')).toEqual([
      { source: 'body', key: '', value: '{bad' },
    ]);
  });

  it('reads forms and multipart', () => {
    expect(bodyValues('a=1+2', 'application/x-www-form-urlencoded')).toEqual([
      { source: 'body', key: 'a', value: 'a', isKey: true },
      { source: 'body', key: 'a', value: '1 2' },
    ]);
    const body =
      '--b\r\nContent-Disposition: form-data; name="t"\r\n\r\nhi\r\n--b\r\nContent-Disposition: form-data; name="f"; filename="../x.php"\r\n\r\nBIN\r\n--b--\r\n';
    expect(parseMultipart(body, 'multipart/form-data; boundary=b')).toEqual([
      ['t', 'hi'],
      ['f', '../x.php'],
    ]);
    expect(parseMultipart(body, 'multipart/form-data')).toEqual([]);
  });

  it('bounds deep JSON', () => {
    let deep: unknown = 'x';
    for (let i = 0; i < 100; i++) deep = [deep];
    expect(bodyValues(JSON.stringify(deep), 'application/json')).toEqual([]);
  });
});

describe('normalizeRequest', () => {
  it('collects every user value except credentials, once', () => {
    const req = normalizeRequest({
      method: 'post',
      url: '/p/%2e%2e/q?x=1',
      headers: {
        cookie: 's=abc',
        authorization: 'Bearer t',
        'content-type': 'application/json',
        'user-agent': 'ua',
      },
      body: new TextEncoder().encode('{"a":"b"}'),
      params: { id: '7', none: undefined },
    });
    expect(req.method).toBe('POST');
    expect(req.path).toBe('/q');
    const sources = req.values.map((v) => `${v.source}:${v.key}`);
    expect(sources).toEqual(
      expect.arrayContaining([
        'path:',
        'query:x',
        'header:user-agent',
        'cookie:s',
        'param:id',
        'body:a',
      ]),
    );
    expect(sources).not.toContain('header:authorization');
    expect(sources).not.toContain('header:cookie');
    expect(req.values).toBe(req.values);
  });

  it('ignores binary and empty bodies', () => {
    expect(
      normalizeRequest({
        method: 'POST',
        url: '/',
        headers: { 'content-type': 'image/png' },
        body: 'x',
      }).body,
    ).toBeUndefined();
    expect(normalizeRequest({ method: 'POST', url: '/', body: '' }).body).toBeUndefined();
  });
});
