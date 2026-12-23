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
    expect(splitTarget('https://x.test/a?b=1#h')).toEqual({
      rawPath: '/a',
      rawQuery: 'b=1',
      looseQuery: 'b=1#h',
    });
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

  it('finds a value however deep the JSON is nested', () => {
    // Written out: `JSON.stringify` recurses, and overflows a worker's stack on Node 22 and 24.
    const deep = `${'['.repeat(5000)}"x"${']'.repeat(5000)}`;
    expect(bodyValues(deep, 'application/json').map((v) => v.value)).toEqual(['x']);
  });

  it('reads a body without a telling type every way it could be parsed', () => {
    const values = (body: string, type: string) => bodyValues(body, type).map((v) => v.value);
    expect(values('{"a":"b"}', 'text/plain')).toEqual(['{"a":"b"}', 'a', 'b']);
    expect(values('a=b%27', 'text/plain')).toEqual(['a=b%27', 'a', "b'"]);
    expect(values('<u id="7"><n>O&apos;Brien</n><![CDATA[<raw>]]></u>', 'application/xml')).toEqual(
      expect.arrayContaining(['7', "O'Brien", '<raw>']),
    );
    expect(values('\uFEFF{"a":"b"}', 'application/json')).toEqual(['a', 'b']);
  });

  it('reads the string literals of a GraphQL document', () => {
    const query = '{ user(name: "O\\u0027Brien", bio: """two\nlines""") { id } }';
    const values = bodyValues(JSON.stringify({ query }), 'application/json').map((v) => v.value);
    expect(values).toEqual(expect.arrayContaining(["O'Brien", 'two\nlines']));
  });

  it('reads multipart with any boundary, and field names as values', () => {
    const body = (b: string) =>
      `--${b}\r\nContent-Disposition: form-data; name="n"\r\n\r\nv\r\n--${b}--`;
    const long = 'b'.repeat(300);
    expect(
      bodyValues(body(long), `multipart/form-data; boundary=${long}`).map((v) => v.value),
    ).toEqual(['n', 'v']);
    const two = 'multipart/form-data; boundary=x; boundary=y';
    expect(bodyValues(body('y'), two).map((v) => v.value)).toEqual(['n', 'v']);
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

  it('ignores binary and empty bodies, and reads text under any type', () => {
    const png = { 'content-type': 'image/png' };
    const read = (body: Uint8Array | string, headers: Record<string, string> = png) =>
      normalizeRequest({ method: 'POST', url: '/', headers, body });
    expect(read(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0, 1)).body).toBeUndefined();
    expect(read(new TextEncoder().encode('{"a":1}')).body).toBe('{"a":1}');
    expect(normalizeRequest({ method: 'POST', url: '/', body: '' }).body).toBeUndefined();
  });

  it('decodes a body in the charset its type names', () => {
    const read = (bytes: Uint8Array, charset: string) =>
      normalizeRequest({
        method: 'POST',
        url: '/',
        headers: { 'content-type': `application/json; charset=${charset}` },
        body: bytes,
      });
    expect(read(new TextEncoder().encode('{"a":"+ACc-"}'), 'utf-7').body).toBe('{"a":"\'"}');
    expect(read(Uint8Array.of(0x27, 0, 0x61, 0), 'utf-16le').body).toBe("'a");
    expect(read(Uint8Array.of(0, 0, 0, 0x27), 'utf-32be').body).toBe("'");
    const unknown = read(Uint8Array.of(0x7d), 'x-made-up');
    expect([unknown.body, unknown.bodyTruncated]).toEqual([undefined, true]);
  });

  it('reads JSON under a type or a charset that hides it, as `request.json()` does', () => {
    const json = '{"q":"x\' OR 1=1 --","n":{"é":1}}';
    const valuesOf = (type: string, body: Uint8Array) => {
      const headers = { 'content-type': type };
      const { values } = normalizeRequest({ method: 'POST', url: '/', headers, body });
      return values.filter(({ source }) => source === 'body').map(({ value }) => value);
    };
    const types = ['application/x-www-form-urlencoded', 'multipart/form-data; boundary=b'];
    const charsets = ['utf-16', 'utf-16be', 'utf-32', 'utf-7', 'ibm866', 'x-made-up'];
    types.push(...charsets.map((name) => `application/json; charset=${name}`));
    const blanks = `${' '.repeat(300)}\n`;
    for (const type of types) {
      for (const text of [json, blanks + json])
        expect({ type, values: valuesOf(type, new TextEncoder().encode(text)) }).toMatchObject({
          values: expect.arrayContaining(["x' OR 1=1 --", 'é']),
        });
    }
    // One broken byte does not make it something else than text: the handler reads the rest.
    const broken = new Uint8Array([...new TextEncoder().encode(json.slice(0, -1)), 0x2c, 0x22]);
    const bytes = new Uint8Array([...broken, 0xff, ...new TextEncoder().encode('":1}')]);
    expect(valuesOf('image/png', bytes)).toContain("x' OR 1=1 --");
  });

  it('reads a form as a form only', () => {
    const { values, bodyOthers } = normalizeRequest({
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
      body: new TextEncoder().encode('a=[1]&b={x}'),
    });
    expect(values.filter(({ source }) => source === 'body').map(({ value }) => value)).toEqual([
      ...['a', '[1]', 'b', '{x}'],
    ]);
    expect(bodyOthers).toEqual([]);
  });

  it('lists a value with a broken escape in the forms lenient decoders give it', () => {
    const req = normalizeRequest({
      method: 'GET',
      url: "/?a=%ff'+x&b=%41",
      headers: { cookie: "c=%ff'" },
    });
    expect(req.query.map(([, v]) => v)).toEqual(["\ufffd' x", "%ff' x", '%ff%27 x', 'A']);
    expect(req.cookies.map(([, v]) => v)).toEqual(["\ufffd'", "%ff'"]);
  });
});
