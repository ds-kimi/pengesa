import { normalizeRequest, type RequestLike, type Rule } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { exposure } from '../src/cve/versions.ts';
import { cveRules, flightScanner, knownVulnerabilities } from '../src/index.ts';

const context = { variants: (value: string) => [value] };

function matches(rules: readonly Rule[], request: RequestLike): string[] {
  const normalized = normalizeRequest(request);
  return rules.filter((rule) => rule.check(normalized, context)).map((rule) => rule.id);
}

const SKIP = 'middleware:middleware:middleware:middleware:middleware';
const SHAPE = '{"then":"$1:__proto__:then"}';
const reply = (body: string, extra: Partial<RequestLike> = {}): RequestLike => ({
  method: 'POST',
  url: '/',
  headers: { 'next-action': 'abc', 'content-type': 'text/plain' },
  body,
  ...extra,
});

describe('exposure', () => {
  const ranges = [
    ['14.3.0-canary.77', '15.0.5'],
    ['16.0.0-canary.0', '16.0.7'],
  ] as const;

  it.each([
    ['15.0.4', 'vulnerable'],
    ['15.0.5', 'patched'],
    ['14.2.30', 'patched'],
    ['14.3.0-canary.76', 'patched'],
    ['14.3.0-canary.77', 'vulnerable'],
    ['16.0.0-canary.3', 'vulnerable'],
    ['16.0.7', 'patched'],
    ['v16.0.6', 'vulnerable'],
    ['latest', 'unknown'],
    [undefined, 'unknown'],
  ])('%s is %s', (version, expected) => {
    expect(exposure(version, ranges)).toBe(expected);
  });
});

describe('installed versions', () => {
  const cves = (next: string) => knownVulnerabilities({ next }).map((v) => v.cve);

  it('knows the canary lines that were fixed on their own', () => {
    expect(cves('15.6.0-canary.57')).toContain('CVE-2025-55182');
    expect(cves('15.6.0-canary.58')).not.toContain('CVE-2025-55182');
    expect(cves('16.1.0-canary.11')).toContain('CVE-2025-55182');
    expect(cves('16.1.0-canary.12')).not.toContain('CVE-2025-55182');
    expect(cves('15.6.0-canary.60')).toContain('CVE-2026-29057');
  });

  it('takes a prerelease for as open as the release after it', () => {
    for (const next of ['13.0.0-canary.4', '14.0.0-canary.9', '14.3.0-canary.10', '15.0.0-rc.1'])
      expect(cves(next)).toContain('CVE-2025-29927');
    for (const next of ['12.3.5', '13.5.11', '14.2.25', '15.2.3'])
      expect(cves(next)).not.toContain('CVE-2025-29927');
    const react = knownVulnerabilities({ reactServerDom: '19.2.0-canary-3fbfb9ba-20250409' });
    expect(react.map((v) => v.cve)).toEqual(['CVE-2025-55182']);
  });

  it('goes by the day in the dated versions of React', () => {
    const open = (reactServerDom: string) => knownVulnerabilities({ reactServerDom }).length === 1;
    for (const line of ['19.3.0-canary-09f05694', '0.0.0-experimental-09f05694'])
      expect(open(`${line}-20251201`), line).toBe(true);
    for (const line of ['19.3.0-canary-7dc903cd', '0.0.0-experimental-7dc903cd'])
      expect(open(`${line}-20251203`), line).toBe(false);
    expect(open('0.0.0-experimental-01ab35a9a-20240228')).toBe(false);
    const rules = cveRules({ reactServerDom: '0.0.0-experimental-09f05694-20251201' });
    expect(rules.map(({ id }) => id)).toContain('cve.2025-55182');
  });
});

describe('cve.2025-29927', () => {
  const header = (value: string): RequestLike => ({
    method: 'GET',
    url: '/admin',
    headers: { 'x-middleware-subrequest': value },
  });

  it('reports the skip depth on any version that is not fixed', () => {
    expect(matches(cveRules(), header(SKIP))).toEqual(['cve.2025-29927']);
    expect(matches(cveRules({ next: '15.2.2' }), header(SKIP))).toEqual(['cve.2025-29927']);
  });

  it('leaves one level alone where Next counts depth', () => {
    expect(matches(cveRules(), header('middleware'))).toEqual([]);
    expect(matches(cveRules({ next: '14.2.0' }), header('src/middleware'))).toEqual([]);
  });

  it('reports any value before Next 14, where one name is enough', () => {
    expect(matches(cveRules({ next: '13.4.0' }), header('middleware'))).toEqual(['cve.2025-29927']);
    expect(matches(cveRules({ next: '12.2.0' }), header('pages/_middleware'))).toEqual([
      'cve.2025-29927',
    ]);
  });

  it('has no rule on a fixed version', () => {
    const ids = cveRules({ next: '16.1.7', reactServerDom: '19.2.1' }).map((rule) => rule.id);
    expect(ids).toEqual([]);
    expect(matches(cveRules({ next: '15.2.3' }), header(SKIP))).toEqual([]);
  });
});

describe('cve.2025-55182', () => {
  it('reports the shape and leaves an ordinary reply alone', () => {
    expect(matches(cveRules(), reply(SHAPE))).toEqual(['cve.2025-55182']);
    expect(matches(cveRules(), reply('[{"user":"$1:profile:name"}]'))).toEqual([]);
  });

  it('is vulnerable through React alone', () => {
    const rules = cveRules({ next: '16.1.7', reactServerDom: '19.1.1' });
    expect(matches(rules, reply(SHAPE))).toEqual(['cve.2025-55182']);
  });

  it('reports a reply whose charset would hide it: the decoder of React reads UTF-8', () => {
    const headers = { 'next-action': 'x', 'content-type': 'text/plain; charset=utf-16' };
    const hidden = {
      method: 'POST',
      url: '/',
      headers,
      body: Uint8Array.from(SHAPE, (c) => c.charCodeAt(0)),
    };
    expect(matches(cveRules(), hidden)).toEqual(['cve.2025-55182']);
  });

  it('reports a reply past the inspection limit only on a vulnerable version', () => {
    const large = reply('["$K1"]', { bodyTruncated: true });
    expect(matches(cveRules({ next: '15.1.0' }), large)).toEqual(['cve.2025-55182']);
    expect(matches(cveRules(), large)).toEqual([]);
    const upload = { ...large, headers: { 'content-type': 'application/octet-stream' } };
    expect(matches(cveRules({ next: '15.1.0' }), upload)).toEqual([]);
    const form = { ...large, headers: { 'content-type': 'multipart/form-data; boundary=b' } };
    expect(matches(cveRules({ next: '15.1.0' }), form)).toEqual(['cve.2025-55182']);
  });
});

describe('flightScanner', () => {
  const body = `--x\r\nContent-Disposition: form-data; name="0"\r\n\r\n{"a":"$1:k:constructor:constructor"}\r\n--x--`;

  it('finds the shape wherever the body is cut into chunks', () => {
    for (let cut = 0; cut <= body.length; cut++) {
      const scanner = flightScanner();
      scanner.push(body.slice(0, cut));
      expect(scanner.push(body.slice(cut)), `cut at ${cut}`).toBe(true);
    }
  });

  it('reads bytes as it reads text, one byte at a time', () => {
    const scanner = flightScanner();
    const text = body.replace('constructor"', 'c\\u006fnstructor"');
    const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
    let found = false;
    for (const byte of bytes) found = scanner.push(Uint8Array.of(byte));
    expect(found).toBe(true);
  });

  it('stays found once it has found', () => {
    const scanner = flightScanner();
    expect(scanner.push('"$1:__proto__:x"')).toBe(true);
    expect(scanner.push('harmless')).toBe(true);
  });

  it('decodes a form body only when told it is one', () => {
    const encoded = 'a=%5B%22%241%3Aconstructor%3Ax%22%5D';
    expect(flightScanner({ percentEncoded: true }).push(encoded)).toBe(true);
    expect(flightScanner().push(encoded)).toBe(false);
  });

  it.each([
    '"$1:name:first"',
    '"constructor"',
    '"a:constructor:b"',
    '"$1:constructors:x"',
    '"$1:my__proto__:x"',
    '{"note":"say \\"$1:constructor\\" aloud"}',
    '"$5:00"',
  ])('leaves %s alone', (text) => {
    expect(flightScanner().push(text)).toBe(false);
  });

  it('keeps no more than a segment of a body of any size', () => {
    const scanner = flightScanner();
    const chunk = `"$1:${'a'.repeat(65_536)}`;
    for (let i = 0; i < 64; i++) scanner.push(chunk);
    expect(scanner.push(':constructor"')).toBe(true);
  });
});

describe('cve.2026-29057', () => {
  const chunked = (method: string): RequestLike => ({
    method,
    url: '/backend/x',
    headers: { 'transfer-encoding': 'chunked' },
  });

  it('reports chunked DELETE and OPTIONS until the version is fixed', () => {
    expect(matches(cveRules(), chunked('DELETE'))).toEqual(['cve.2026-29057']);
    expect(matches(cveRules({ next: '16.1.6' }), chunked('OPTIONS'))).toEqual(['cve.2026-29057']);
    expect(matches(cveRules(), chunked('POST'))).toEqual([]);
    expect(matches(cveRules({ next: '16.1.7' }), chunked('DELETE'))).toEqual([]);
  });
});

describe('knownVulnerabilities', () => {
  it('names each advisory an installed version is open to, with the fixing release', () => {
    const found = knownVulnerabilities({ next: '15.2.2' });
    expect(found.map((v) => [v.cve, v.fixedIn])).toEqual([
      ['CVE-2025-29927', '15.2.3'],
      ['CVE-2025-55182', '15.2.6'],
      ['CVE-2026-29057', '15.5.13'],
    ]);
  });

  it('finds nothing for a patched or unknown version', () => {
    expect(knownVulnerabilities({ next: '16.5.3' })).toEqual([]);
    expect(knownVulnerabilities({})).toEqual([]);
    expect(knownVulnerabilities({ reactServerDom: '19.1.1' }).map((v) => v.package)).toEqual([
      'reactServerDom',
    ]);
  });
});
