import { describe, expect, it } from 'vitest';
import {
  addressOf,
  buildCandidates,
  classifyHost,
  detectNoSqlInjection,
  detectPathTraversal,
  detectPrototypePollution,
  detectReflectedXss,
  detectSsrf,
  escapedTail,
  formatIp,
  looksLikeJndiLookup,
  looksLikeSsrf,
  looksLikeTemplateInjection,
  pathSegments,
  targetOf,
  tokenizeHtml,
  type UserValue,
} from '../src/index.ts';

const candidates = (value: string) => buildCandidates([{ source: 'query', key: 'q', value }]);
const body = (key: string, value: string, isKey = false): UserValue =>
  isKey ? { source: 'body', key, value, isKey } : { source: 'body', key, value };

describe('path traversal', () => {
  it('knows which values climb out', () => {
    expect(escapedTail('../../etc/passwd')).toEqual(['etc', 'passwd']);
    expect(escapedTail('a/../b')).toBeUndefined();
    expect(escapedTail('a/../../b')).toEqual(['b']);
    expect(escapedTail('..\\x')).toEqual(['x']);
  });

  it('finds the climb before and after normalisation', () => {
    expect(
      detectPathTraversal('/up/../../etc/passwd', candidates('../../etc/passwd')),
    ).toBeDefined();
    expect(detectPathTraversal('/etc/passwd', candidates('../../etc/passwd'))).toBeDefined();
    expect(detectPathTraversal('/up/etc/passwdx', candidates('../../etc/passwd'))).toBeUndefined();
  });

  it('finds the climb under up to two names the application added', () => {
    expect(detectPathTraversal('/srv/app/vendor/x.mjs', candidates('../../vendor'))).toBeDefined();
    expect(detectPathTraversal('/srv/www/42/a.png', candidates('../../www'))).toBeDefined();
    expect(detectPathTraversal('/srv/docs/p/1/b.md', candidates('../docs'))).toBeUndefined();
  });

  it('finds the climb when the application added an ending to the name', () => {
    expect(detectPathTraversal('/srv/db.json', candidates('../../db'))).toBeDefined();
    expect(detectPathTraversal('/srv/db-small.png', candidates('../../db'))).toBeDefined();
    expect(detectPathTraversal('/srv/dbase/x', candidates('../../db'))).toBeUndefined();
  });

  it('takes a value of ".." alone only when it climbs twice into a normalised path', () => {
    expect(detectPathTraversal('/srv/app/.env', candidates('../..'))).toBeDefined();
    expect(detectPathTraversal('/srv/app/.env', candidates('..\\..\\..'))).toBeDefined();
    expect(detectPathTraversal('/srv/app/data.json', candidates('..'))).toBeUndefined();
    expect(detectPathTraversal('/srv/a/../b/.env', candidates('../..'))).toBeUndefined();
  });

  it('takes an absolute value only when it names the file', () => {
    expect(detectPathTraversal('/etc/passwd', candidates('/etc/passwd'))).toBeDefined();
    expect(detectPathTraversal('/etc/passwd.json', candidates('/etc/passwd'))).toBeDefined();
    expect(detectPathTraversal('/usr/lib/x.js', candidates('/usr'))).toBeUndefined();
    expect(detectPathTraversal('/srv', candidates('//'))).toBeUndefined();
  });

  it('knows a file: URL in any spelling', () => {
    for (const value of ['FILE:///srv/Key', 'fi\tle:///srv/Key', ' file:/srv/Key'])
      expect(detectPathTraversal(new URL(value).href, candidates(value)), value).toBeDefined();
  });

  // `fs` gets `new URL(value)`; the hook sees its `href`.
  it('reads a file: URL the way the URL parser does', () => {
    const href = 'file:///C:/Users/me/AppData/Local/Temp/x/secret.txt';
    expect(
      detectPathTraversal(
        href,
        candidates('file://C:\\Users\\me\\AppData\\Local\\Temp\\x\\secret.txt'),
      ),
    ).toBeDefined();
    expect(
      detectPathTraversal(href, candidates('file:///C:/Users/me/AppData/Local/Temp/x/secret.txt')),
    ).toBeDefined();
    expect(
      detectPathTraversal('file:///etc/passwd', candidates('file:///srv/www/../../etc/passwd')),
    ).toBeDefined();
    expect(
      detectPathTraversal('file:///tmp/a%20b/secret', candidates('/tmp/a b/secret')),
    ).toBeDefined();
    expect(
      detectPathTraversal('file:///etc/passwd', candidates('file:///etc/passwd')),
    ).toBeDefined();
    expect(detectPathTraversal('file:///usr/lib/x.js', candidates('file:///usr'))).toBeUndefined();
  });

  it('takes "\\" and "/" alike in a Windows path', () => {
    expect(
      detectPathTraversal('C:/app/secret.txt', candidates('C:\\app\\secret.txt')),
    ).toBeDefined();
    expect(
      detectPathTraversal('C:\\app\\secret.txt', candidates('C:\\app\\secret.txt')),
    ).toBeDefined();
    expect(detectPathTraversal('C:\\app\\public\\x.txt', candidates('C:\\app'))).toBeUndefined();
  });
});

describe('a path the application or its platform reads in its own way', () => {
  const found = (path: string, value: string) => detectPathTraversal(path, candidates(value));

  it('reads a value the way `new URL(value, base)` does', () => {
    const base = 'file:///srv/app/files/';
    for (const value of [
      '../../key#',
      '../../key?x',
      '.\t./.\n./key',
      '../../a%3f/../%6bey#',
      '../../.env#',
      '/etc/key#x',
      '/etc\t/key',
      'file:../../key',
      'FILE:..\\..\\key',
      '\x01../../key',
      '\x01/etc/key',
    ])
      expect(found(new URL(value, base).href, value), JSON.stringify(value)).toBeDefined();
    expect(found('/srv/app/files/a.txt', 'a.txt?x=../..')).toBeUndefined();
  });

  it('reads a drive without a slash after it, and the other name of a content, as Windows does', () => {
    expect(found('C:\\Windows\\win.ini', 'C:Windows/win.ini')).toBeDefined();
    expect(found('C:\\work\\key.txt', 'C:key.txt')).toBeDefined();
    expect(found('D:\\app\\public\\.env::$DATA', '.env::$DATA')).toBeDefined();
    expect(found('C:\\work\\key.txt.json', 'C:key.txt')).toBeDefined();
    expect(found('C:\\work\\key', 'C:key/')).toBeDefined();
    expect(found('C:\\', 'C:..')).toBeDefined();
    expect(found('C:\\work\\key', 'file:///C:key')).toBeDefined();
    expect(found('file:///C:key', 'file:///C:key')).toBeDefined();
    expect(
      found('D:\\a\\.git::$INDEX_ALLOCATION\\config', '.git::$INDEX_ALLOCATION/config'),
    ).toBeDefined();
    // Elsewhere these are names of files like others.
    expect(found('/srv/cache/a:12', 'a:12')).toBeUndefined();
    expect(found('a:12', 'a:12')).toBeUndefined();
    expect(found('D:\\app\\public\\key.txt', 'C:key.txt')).toBeUndefined();
  });

  it('takes a backslash for a letter too, as every system but Windows does', () => {
    const value = 'x\\x\\x\\x/../../../etc/key';
    expect(found('/srv/etc/key', value)).toBeDefined();
    expect(found(`/srv/app/files/${value}`, value)).toBeDefined();
    expect(found('/etc/key', '/x\\x/../etc/key')).toBeDefined();
    expect(found('/srv/app/files/a\\b/c', 'a\\b/c')).toBeUndefined();
  });

  it('counts the steps of a climb, whatever names they take back', () => {
    expect(found('/srv/app/config.json', 'x/../../..')).toBeDefined();
    expect(found('/srv/app', '../b/../..')).toBeDefined();
    expect(found('/srv/app/files', 'x/../..')).toBeUndefined();
    expect(found('/srv/app/files/a', 'x/y/../..')).toBeUndefined();
  });

  it('knows an absolute directory with a slash after it', () => {
    expect(found('/etc/ssl/', '/etc/ssl')).toBeDefined();
    expect(found('/etc/ssl/x', '/etc/ssl')).toBeUndefined();
  });

  it('finds the climb in the rest of an address, past the names in front', () => {
    const url = '/api/v1/files/..%2f..%2fa/b/c/d.txt';
    const values = buildCandidates([{ source: 'path', key: '', value: url }, ...pathSegments(url)]);
    expect(detectPathTraversal('/srv/a/b/c/d.txt', values)).toBeDefined();
    // `:version` is a value too, and its steps must not use up those of the file.
    const twice = '/api/x%2f../files/all/..%2fa/b/c/d.txt';
    const all = buildCandidates([
      { source: 'path', key: '', value: twice },
      ...pathSegments(twice),
    ]);
    expect(detectPathTraversal('/srv/a/b/c/d.txt', all)).toBeDefined();
    expect(pathSegments('/api/v1/files/a.txt').map(({ value }) => value)).toEqual([
      'api',
      'v1',
      'files',
      'a.txt',
    ]);
  });
});

describe('a secret file under another spelling of its name', () => {
  const found = (path: string, value: string) => detectPathTraversal(path, candidates(value));

  it.each([
    ['/srv/app/files/.env', '.env/'],
    ['/srv/app/files/.env/', '.env/'],
    ['/srv/app/files/.env', '.env/x/..'],
    ['/srv/app/files/.env', `.env${'/.'.repeat(200)}`],
    // Where `\` is a letter, one `..` takes all of `a\b` back.
    ['/srv/app/files/.env', '.env/a\\b/..'],
    ['/srv/app/files/.env', '.env/x\\id_rsa\\y/..'],
    ['C:\\app\\files\\.env', 'C:.env'],
    ['C:\\app\\.git\\config', 'c:.git/config'],
    ['C:\\app\\files\\.env::$DATA', '.env::$DATA'],
    ['C:\\app\\files\\.env::$data', '.env::$data'],
    ['C:\\app\\.git::$INDEX_ALLOCATION\\config', '.git::$INDEX_ALLOCATION/config'],
    ['C:\\app\\.git:$I30:$INDEX_ALLOCATION\\config', '.git:$I30:$INDEX_ALLOCATION/config'],
  ])('%s, asked for as %s', (path, value) => {
    expect(found(path, value)).toBeDefined();
  });

  it('leaves a name that only begins like one', () => {
    for (const name of ['.env.example/', '.env/x', '.env::$DATA/x', '.gitignore', 'id_rsa.pub'])
      expect(found(`/srv/app/files/${name}`, name), name).toBeUndefined();
  });
});

describe('a relative path with a drive, on Windows', () => {
  it('climbs where `resolve` applies it', () => {
    const key = 'C:\\key.txt';
    for (const value of ['C:..\\..\\key.txt', 'c:../../key.txt'])
      expect(detectPathTraversal(key, candidates(value)), value).toBeDefined();
    expect(detectPathTraversal('C:\\', candidates('C:..\\..'))).toBeDefined();
    // No climb. The drive decides, since the folder the application gave is not known here.
    expect(detectPathTraversal('C:\\app\\a.txt', candidates('C:a.txt'))?.reason).toBe(
      'value names a file of a drive',
    );
    const beside = [...candidates('..'), ...candidates('C:report.pdf')];
    expect(detectPathTraversal('C:\\srv\\report.pdf', beside)).toBeDefined();
  });
});

describe('a single ".." and the name of the file, as two values', () => {
  const found = (path: string, ...values: UserValue[]) =>
    detectPathTraversal(path, buildCandidates(values))?.reason;
  const at = (source: UserValue['source'], value: string): UserValue => ({
    source,
    key: value,
    value,
  });
  const step = at('query', '..');

  it('is a climb once the app joined them', () => {
    const file = at('query', 'report.pdf');
    expect(found('/srv/report.pdf', step, file)).toContain('another value');
    expect(found('/srv/report.pdf', at('query', '..\\'), file)).toBeDefined();
    expect(found('/srv/a/b.txt', at('path', '%2e%2e'), at('path', 'a%2fb.txt'))).toBeDefined();
  });

  it('is nothing when one of them has no part in the path', () => {
    expect(found('/srv/report.pdf', step)).toBeUndefined();
    expect(found('/srv/report.pdf', step, at('query', 'port.pdf'))).toBeUndefined();
    expect(found('/srv/views/search.html', step, at('path', 'search'))).toBeUndefined();
    // `GET /logo.png?q=..`: the address of a file is not a climb.
    expect(found('/srv/public/logo.png', step, at('path', 'logo.png'))).toBeUndefined();
    expect(found('/srv/en', step, at('header', 'en'))).toBeUndefined();
  });
});

describe('SSRF targets', () => {
  const dotted = (host: string) => {
    const ip = addressOf(host);
    return ip && formatIp(ip);
  };

  it('reads every spelling of an address', () => {
    for (const host of ['127.0.0.1', '2130706433', '0x7f000001', '0177.0.0.1', '127.1', '0x7f.1'])
      expect(dotted(host), host).toBe('127.0.0.1');
    expect(dotted('::ffff:127.0.0.1')).toBe('127.0.0.1');
    expect(dotted('64:ff9b::a00:1')).toBe('10.0.0.1');
    expect(addressOf('example.com')).toBeNull();
    expect(addressOf('1.2.3.4.5')).toBeNull();
    expect(addressOf('256.1.1.1')).toBeNull();
  });

  it('classifies addresses and names', () => {
    expect(classifyHost('169.254.169.254')).toBe('metadata');
    expect(classifyHost('169.254.1.1')).toBe('link-local');
    expect(classifyHost('172.31.255.255')).toBe('private');
    expect(classifyHost('172.32.0.0')).toBe('public');
    expect(classifyHost('fd12::1')).toBe('private');
    expect(classifyHost('db.internal')).toBe('internal-name');
    expect(classifyHost('Foo.LOCALHOST.')).toBe('loopback');
    expect(classifyHost('example.com')).toBe('public');
  });

  it('reads the host a browser would dial', () => {
    expect(targetOf('http://a@b@127.0.0.1:80/x')?.host).toBe('127.0.0.1');
    expect(targetOf('HTTP:\\\\Example.com\\x')).toEqual({
      scheme: 'http',
      host: 'example.com',
      port: 80,
    });
    expect(targetOf('http://[::1]:8080/')?.host).toBe('::1');
    expect(targetOf('not a url')).toBeUndefined();
  });

  it('reads a value padded with a million blanks at once', () => {
    const started = performance.now();
    expect(looksLikeSsrf(`a${' '.repeat(1_000_000)}b`)).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('needs the request to name the host', () => {
    const local = { host: '127.0.0.1' };
    expect(detectSsrf(local, candidates('http://2130706433/x'))).toBeDefined();
    expect(detectSsrf(local, candidates('https://example.com/'))).toBeUndefined();
    const rebound = { host: 'a.example', address: '10.0.0.1' };
    expect(detectSsrf(rebound, candidates('http://a.example/'))).toBeDefined();
    expect(
      detectSsrf({ host: 'a.example', address: '93.184.215.14' }, candidates('http://a.example/')),
    ).toBeUndefined();
  });

  it('takes a value that says its port to name that port only', () => {
    const redis = candidates('http://127.0.0.1:6379/');
    expect(detectSsrf({ host: '127.0.0.1', port: 6379 }, redis)).toBeDefined();
    expect(detectSsrf({ host: '127.0.0.1', port: 5432 }, redis)).toBeUndefined();
    expect(detectSsrf({ host: '127.0.0.1' }, redis)).toBeDefined();
    expect(
      detectSsrf({ host: '127.0.0.1', port: 443 }, candidates('https://127.0.0.1/')),
    ).toBeDefined();
    expect(
      detectSsrf({ host: '127.0.0.1', port: 5432 }, candidates('https://127.0.0.1/')),
    ).toBeUndefined();
    expect(detectSsrf({ host: '::1', port: 9000 }, candidates('[::1]:9000'))).toBeDefined();
    expect(detectSsrf({ host: '10.0.0.5', port: 5432 }, candidates('10.0.0.5'))).toBeDefined();
  });

  it('takes the two ports of the web for one, except in a header', () => {
    const https = { host: '10.0.0.5', port: 443 };
    const [value] = candidates('http://10.0.0.5/');
    expect(detectSsrf(https, [value as never])).toBeDefined();
    const origin = { ...value, source: 'header', key: 'origin' };
    expect(detectSsrf(https, [origin as never])).toBeUndefined();
  });

  it('finds a value that ends the host the application began', () => {
    const inside = { host: 'example.com.evil.test', address: '10.0.0.1', port: 80 };
    expect(detectSsrf(inside, candidates('.evil.test/x'))).toBeDefined();
    expect(detectSsrf(inside, candidates('ada@evil.test'))).toBeUndefined();
    expect(detectSsrf({ host: '10.0.0.5' }, candidates('.5'))).toBeUndefined();
  });

  it('does not take a header that describes the client for a target', () => {
    const peer = [
      { text: '127.0.0.1', source: 'header', key: 'x-forwarded-for', original: '127.0.0.1' },
    ];
    expect(detectSsrf({ host: '127.0.0.1', port: 5432 }, peer as never)).toBeUndefined();
    const chosen = [{ ...peer[0], key: 'x-callback-host' }];
    expect(detectSsrf({ host: '127.0.0.1', port: 5432 }, chosen as never)).toBeDefined();
  });
});

describe('an IPv6 address without its brackets', () => {
  it.each([
    ['::1', '::1'],
    ['fd00:ec2::254', 'fd00:ec2::254'],
    ['0:0:0:0:0:0:0:1', '::1'],
    ['::ffff:10.0.0.5', '10.0.0.5'],
    ['FE80::1%eth0', 'fe80::1%eth0'],
    ['::1]/admin#', '::1'],
    ['::1]:6379/x@y', '::1'],
    ['::1%a:b', '::1%a:b'],
    ['::\t1', '::1'],
    // In front of an `@` it is the name of a user.
    ['::1]@10.0.0.5', '10.0.0.5'],
    ['::1%@10.0.0.5', '10.0.0.5'],
  ])('%s names the host %s', (value, host) => {
    expect(detectSsrf({ host, port: 6379 }, candidates(value))).toBeDefined();
  });

  it('is not seen in what only looks like one', () => {
    const target = { host: '::1', port: 6379 };
    for (const value of ['1', '10:30', '::2', 'a::1 b', 'x::1', '::1::'])
      expect(detectSsrf(target, candidates(value)), value).toBeUndefined();
    expect(detectSsrf({ host: '10.0.0.5', port: 6379 }, candidates('10.0.0.5:80'))).toBeUndefined();
  });
});

describe('reflected XSS', () => {
  it('covers the document end to end', () => {
    const html = '<!doctype html><a href=x title="y" z>t</a><!-- c --><script>1<2</script><b';
    const tokens = tokenizeHtml(html);
    expect(tokens[0]?.start).toBe(0);
    expect(tokens.at(-1)?.end).toBe(html.length);
    tokens.forEach((token, i) => {
      if (i > 0) expect(token.start).toBe(tokens[i - 1]?.end);
    });
  });

  it('names the attribute of a value', () => {
    const html = '<a HREF="u" onclick=\'c\' data-x=1>';
    const values = tokenizeHtml(html).filter((t) => t.kind === 'value');
    expect(values.map((t) => `${t.attribute}=${html.slice(t.start, t.end)}`)).toEqual([
      'href=u',
      'onclick=c',
      'data-x=1',
    ]);
  });

  it('finds markup and leaves text', () => {
    expect(detectReflectedXss('<p><b>x</b></p>', candidates('<b>x</b>'))).toBeDefined();
    expect(detectReflectedXss('<p>a < b</p>', candidates('a < b'))).toBeUndefined();
    expect(detectReflectedXss('<i title="a b">', candidates('a b'))).toBeUndefined();
    expect(detectReflectedXss('<i title=a b>', candidates('a b'))).toBeDefined();
    expect(detectReflectedXss('<i onclick="f(\'a b\')">', candidates('a b'))).toBeDefined();
  });

  it('ends a comment where the browser does', () => {
    const img = '<img src=x onerror=alert(1)>';
    for (const value of [`<!-->${img}`, `<!--->${img}`, `<!--x--!>${img}`, '<!-- x'])
      expect(detectReflectedXss(`<p>${value}</p>`, candidates(value)), value).toBeDefined();
    expect(detectReflectedXss('<!-- a - b -->', candidates('a - b'))).toBeUndefined();
  });

  it('finds a script URL only at the start of a URL attribute', () => {
    const js = 'javascript:alert(1)';
    expect(detectReflectedXss(`<a href="${js}">`, candidates(js))).toBeDefined();
    const zeros = '&#000000000106;avascript:alert(1)';
    expect(detectReflectedXss(`<a href="${zeros}">`, candidates(zeros))).toBeDefined();
    expect(detectReflectedXss(`<a href="/go?to=${js}">`, candidates(js))).toBeUndefined();
    expect(detectReflectedXss(`<a title="${js}">`, candidates(js))).toBeUndefined();
  });
});

describe('NoSQL operators', () => {
  it('needs the operator and its operand to come from the request', () => {
    const sent = [
      body('password', 'password', true),
      body('password.$ne', '$ne', true),
      body('password.$ne', 'x'),
    ];
    expect(detectNoSqlInjection({ password: { $ne: 'x' } }, sent)).toBeDefined();
    expect(detectNoSqlInjection({ password: { $ne: 'other' } }, sent)).toBeUndefined();
    expect(detectNoSqlInjection({ age: { $gt: 18 } }, [body('age', '18')])).toBeUndefined();
  });

  it('reads bracket names and JSON inside a value', () => {
    const query: UserValue = { source: 'query', key: 'pin[$gt]', value: '' };
    expect(detectNoSqlInjection({ pin: { $gt: '' } }, [query])).toBeDefined();
    const json: UserValue = { source: 'query', key: 'f', value: '{"a":{"$in":["x"]}}' };
    expect(detectNoSqlInjection({ a: { $in: ['x'] } }, [json])).toBeDefined();
  });

  it.each([
    ['$comment', 'x'],
    ['$expr', '1'],
    ['$where', 'true'],
  ])('finds %s sent as the name of a field, for { [field]: value }', (operator, operand) => {
    const sent = [body('field', operator), body('value', operand)];
    expect(detectNoSqlInjection({ [operator]: operand }, sent)).toBeDefined();
    expect(detectNoSqlInjection({ [operator]: 'the own one' }, sent)).toBeUndefined();
    // A filter form, where the application takes the comparison from a list.
    const form = [body('op', '$gt'), body('value', '5')];
    expect(detectNoSqlInjection({ age: { $gt: 5 } }, form)).toBeUndefined();
  });

  it('sees a constant a schema cast before the query', () => {
    const sent = (value: string): UserValue[] => [{ source: 'query', key: 'a[$ne]', value }];
    const day = new Date('2026-01-02');
    const id = { toHexString: () => 'a'.repeat(24) };
    class Id {
      toHexString = id.toHexString;
    }
    // `Decimal128` and `Long` of the driver, which does not load on Edge runtimes.
    class Bson {
      _bsontype = 'Decimal128';
      #text: string;
      constructor(text: string) {
        this.#text = text;
      }
      toString() {
        return this.#text;
      }
    }
    const cases: [unknown, string, string][] = [
      [1, '1.0', '2'],
      [true, 'yes', 'no'],
      [day, '2026-01-02', '2026-01-03'],
      [new Id(), 'A'.repeat(24), 'b'.repeat(24)],
      [new Bson('1.50'), '1.5', '2'],
      [new Bson('0'), '0', '1'],
      ['ada@example.com', ' Ada@Example.com', 'bob'],
      [1, 'true', 'false'],
    ];
    for (const [cast, same, other] of cases) {
      expect(detectNoSqlInjection({ a: { $ne: cast } }, sent(same)), same).toBeDefined();
      expect(detectNoSqlInjection({ a: { $ne: cast } }, sent(other)), other).toBeUndefined();
    }
  });

  it('knows the stages of an update written as a pipeline', () => {
    for (const stage of ['$addFields', '$replaceWith', '$project']) {
      const sent = [body(`0.${stage}.role`, 'admin')];
      expect(detectNoSqlInjection([{ [stage]: { role: 'admin' } }], sent), stage).toBeDefined();
      expect(detectNoSqlInjection([{ [stage]: { role: 'x' } }], sent)).toBeUndefined();
    }
  });

  it('reads the JavaScript of $where, $function and Code as JavaScript', () => {
    const sent = [body('v', '0||1'), body('n', 'Smith (Jr) & co')];
    const run = (code: string) => ({
      $expr: { $function: { body: code, args: ['$n'], lang: 'js' } },
    });
    expect(detectNoSqlInjection({ $where: 'this.v == 0||1' }, sent)).toBeDefined();
    expect(detectNoSqlInjection({ $where: { code: 'this.v == 0||1' } }, sent)).toBeDefined();
    expect(detectNoSqlInjection(run('return v == 0||1'), sent)).toBeDefined();
    expect(detectNoSqlInjection({ $where: "this.n == 'Smith (Jr) & co'" }, sent)).toBeUndefined();
  });

  // Found on hackathon-starter: connect-mongo looks a session up with
  // `expires: { $gt: new Date() }` on every request, and a profile field
  // that held JSON text with a `$gt` key was taken for its source.
  it('leaves alone an operand only the application can have built', () => {
    const note: UserValue = { source: 'body', key: 'name', value: '{"$gt": "a note"}' };
    const session = {
      _id: 's1',
      $or: [{ expires: { $exists: false } }, { expires: { $gt: new Date() } }],
    };
    expect(detectNoSqlInjection(session, [note])).toBeUndefined();
    class ObjectId {}
    expect(detectNoSqlInjection({ _id: { $gt: new ObjectId() } }, [note])).toBeUndefined();
    expect(detectNoSqlInjection({ pin: { $gt: 'a note' } }, [note])).toBeDefined();
    const none: UserValue = { source: 'body', key: 'password.$ne', value: '$ne', isKey: true };
    expect(detectNoSqlInjection({ password: { $ne: null } }, [none])).toBeDefined();
  });
});

describe('prototype pollution, templates, JNDI', () => {
  it('needs the request to hold the route to the prototype', () => {
    const path = ['__proto__', 'x'];
    expect(detectPrototypePollution(path, [body('__proto__.x', '1')])).toBeDefined();
    expect(detectPrototypePollution(path, [body('p', '__proto__.x')])).toBeDefined();
    expect(detectPrototypePollution(path, [body('p', 'x')])).toBeUndefined();
    expect(detectPrototypePollution(['a', 'b'], [body('__proto__.x', '1')])).toBeUndefined();
  });

  it('tells an expression from a placeholder', () => {
    expect(looksLikeTemplateInjection('{{7*7}}')).toBeDefined();
    expect(looksLikeTemplateInjection('{{ name }}')).toBeUndefined();
  });

  it('unwraps nested lookups a bounded number of times', () => {
    expect(looksLikeJndiLookup(`\${\${::-j}\${::-n}\${::-d}\${::-i}:ldap://x/a}`)).toBeDefined();
    expect(looksLikeJndiLookup(`\${env:PATH}`)).toBeUndefined();
    const deep = `${'${lower:'.repeat(20)}j${'}'.repeat(20)}ndi:x`;
    expect(looksLikeJndiLookup(`\${${deep}}`)).toBeUndefined();
  });
});
