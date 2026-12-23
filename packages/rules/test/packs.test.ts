import { checkRule, normalizeRequest, type RequestLike, type Rule } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { defaultRules, probeRules, protocolRules, rulesFor } from '../src/index.ts';

const context = { variants: (value: string) => [value] };

function matches(rules: readonly Rule[], request: RequestLike): string[] {
  const normalized = normalizeRequest(request);
  const ids = rules.filter((rule) => rule.check(normalized, context)).map((rule) => rule.id);
  return [...new Set(ids)];
}

const get = (url: string, headers?: Record<string, string>): RequestLike => ({
  method: 'GET',
  url,
  headers,
});

describe('default pack', () => {
  it('holds valid rules that all ship as preview', () => {
    for (const rule of defaultRules) {
      expect(checkRule(rule), rule.id).toBeUndefined();
      expect(rule.level, rule.id).toBe(rule.id === 'ua.deny' ? 'stable' : 'preview');
    }
  });

  it('drops the rules of fixed vulnerabilities when told the versions', () => {
    const ids = (rules: readonly Rule[]) => new Set(rules.map((rule) => rule.id));
    expect(ids(defaultRules).has('cve.2025-55182')).toBe(true);
    const current = ids(rulesFor({ next: '16.2.0', reactServerDom: '19.2.3' }));
    expect([...current].filter((id) => id.startsWith('cve.'))).toEqual([]);
    expect(current.has('probe.dotenv')).toBe(true);
  });
});

describe('protocol rules', () => {
  it.each([
    [get('/admin', { 'x-invoke-path': '/admin' }), 'protocol.internal-header'],
    [get('/a', { 'x-http-method-override': 'DELETE' }), 'protocol.method-override'],
    [get('/files/a.php%00.png'), 'protocol.null-byte'],
    [get('/d?f=a%00'), 'protocol.null-byte'],
    [get('/', { 'x-pad': 'a'.repeat(5000) }), 'protocol.oversized-header'],
  ])('%#: reports %s', (request, id) => {
    expect(matches(protocolRules, request)).toEqual([id]);
  });

  it('looks at every override a request carries', () => {
    const post = (url: string, headers?: Record<string, string>): RequestLike => ({
      ...get(url, headers),
      method: 'POST',
    });
    expect(matches(protocolRules, post('/a?_method=PATCH'))).toEqual([]);
    expect(matches(protocolRules, post('/a?_method=PATCH&_method=TRACE'))).toEqual([
      'protocol.method-override',
    ]);
    expect(
      matches(protocolRules, post('/a', { 'x-http-method': 'PUT', 'x-method-override': 'TRACK' })),
    ).toEqual(['protocol.method-override']);
  });

  it('leaves what browsers and Next send alone', () => {
    const headers = {
      'x-nextjs-data': '1',
      'x-middleware-prefetch': '1',
      cookie: 'a'.repeat(9000),
    };
    expect(matches(protocolRules, get('/dashboard', headers))).toEqual([]);
  });
});

describe('probe rules', () => {
  it.each([
    ['/.env', 'probe.dotenv'],
    ['/app/.env.production', 'probe.dotenv'],
    ['/.env;.jpg', 'probe.dotenv'],
    ['/.git/config', 'probe.vcs'],
    ['/.aws/credentials', 'probe.secrets'],
    ['/wp-login.php', 'probe.cms'],
    ['/actuator/env', 'probe.server-tools'],
    ['/actuator', 'probe.server-tools'],
    ['/api/actuator', 'probe.server-tools'],
  ])('%s is %s', (url, id) => {
    expect(matches(probeRules, get(url))).toEqual([id]);
  });

  it.each(['/', '/environment', '/docs/using-.env', '/git', '/docs/server-status', '/actuators'])(
    'leaves %s alone',
    (url) => {
      expect(matches(probeRules, get(url))).toEqual([]);
    },
  );

  it('knows a tool by its user agent and not a library', () => {
    expect(matches(probeRules, get('/', { 'user-agent': 'sqlmap/1.9.9#stable' }))).toEqual([
      'probe.scanner-agent',
    ]);
    expect(matches(probeRules, get('/', { 'user-agent': 'curl/8.11.1' }))).toEqual([]);
  });
});
