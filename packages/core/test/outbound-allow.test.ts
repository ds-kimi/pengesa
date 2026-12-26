import { describe, expect, it } from 'vitest';
import { compileOutboundAllow, resolveConfig } from '../src/index.ts';

describe('outbound.allow', () => {
  const allow = compileOutboundAllow([
    'api.example.com',
    '*.example.org',
    'db.internal:5432',
    '10.0.0.5',
    '::1',
    '[fd00::1]:443',
  ]);

  it('matches a name on any port, without case or trailing dot', () => {
    expect(allow('api.example.com', 443)).toBe(true);
    expect(allow('API.Example.COM.', 8080)).toBe(true);
    expect(allow('example.com', 443)).toBe(false);
    expect(allow('api.example.com.evil.test', 443)).toBe(false);
  });

  it('matches subdomains of a wildcard, not the bare name', () => {
    expect(allow('a.b.example.org', 443)).toBe(true);
    expect(allow('example.org', 443)).toBe(false);
    expect(allow('badexample.org', 443)).toBe(false);
  });

  it('knows a name in another script by its xn-- form, which is what is dialled', () => {
    const named = compileOutboundAllow(['b\u00fccher.example', '*.b\u00fccher.example:443']);
    expect(named('xn--bcher-kva.example', 80)).toBe(true);
    expect(named('api.xn--bcher-kva.example', 443)).toBe(true);
    expect(named('bcher.example', 80)).toBe(false);
  });

  it('does not end a name where a URL would', () => {
    // A resolver asks for all of it, which is a name of `evil.test`.
    for (const sign of ['/', '\\', '?', '#', ':80/'])
      expect(allow(`api.example.com${sign}é.evil.test`, 443), sign).toBe(false);
    expect(allow('é@api.example.com', 443)).toBe(false);
  });

  it('holds an entry with a port to that port', () => {
    expect(allow('db.internal', 5432)).toBe(true);
    expect(allow('db.internal', 5433)).toBe(false);
    expect(allow('db.internal', undefined)).toBe(false);
  });

  it('takes addresses, IPv6 bare or bracketed with a port', () => {
    expect(allow('10.0.0.5', 80)).toBe(true);
    expect(allow('::1', 6379)).toBe(true);
    expect(allow('fd00::1', 443)).toBe(true);
    expect(allow('fd00::1', 80)).toBe(false);
  });

  it('is undefined when not set, and validated at start-up', () => {
    expect(resolveConfig({}).outboundAllow).toBeUndefined();
    expect(resolveConfig({ outbound: { allow: [] } }).outboundAllow).toEqual([]);
    expect(() => resolveConfig({ outbound: { allow: ['a b'] } })).toThrow(/outbound.allow: "a b"/);
    expect(() => resolveConfig({ outbound: { allow: ['h:99999'] } })).toThrow(/outbound.allow/);
    expect(() => resolveConfig({ outbound: { hosts: [] } } as never)).toThrow(
      /unknown option "hosts"/,
    );
    expect(() => resolveConfig({ outbound: 'x' } as never)).toThrow(/outbound must be an object/);
  });
});
