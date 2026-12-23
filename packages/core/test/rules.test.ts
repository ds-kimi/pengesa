import { describe, expect, it } from 'vitest';
import {
  actionFor,
  checkRule,
  compileAllow,
  evaluateRules,
  normalizeRequest,
  parseIp,
  type Rule,
} from '../src/index.ts';

const config = (mode: 'off' | 'monitor' | 'block', rules = {}, forcedByEnv = false) => ({
  mode,
  rules,
  forcedByEnv,
});

function rule(
  id: string,
  level: Rule['level'],
  phase: Rule['phase'] = 'request',
  hit = true,
): Rule {
  return { id, level, phase, description: id, check: () => (hit ? { reason: id } : null) };
}

describe('actionFor', () => {
  it('blocks only stable rules in block mode', () => {
    expect(actionFor(config('block'), 'a', 'stable')).toEqual({
      action: 'block',
      wouldBlock: true,
    });
    expect(actionFor(config('block'), 'a', 'preview')).toEqual({
      action: 'flag',
      wouldBlock: false,
    });
    expect(actionFor(config('monitor'), 'a', 'stable')).toEqual({
      action: 'flag',
      wouldBlock: true,
    });
    expect(actionFor(config('off'), 'a', 'stable').action).toBe('off');
  });

  it('lets per-rule settings win, except under the kill switch', () => {
    expect(actionFor(config('monitor', { a: 'block' }), 'a', 'preview').action).toBe('block');
    expect(actionFor(config('block', { a: 'monitor' }), 'a', 'stable').action).toBe('flag');
    expect(actionFor(config('block', { a: 'off' }), 'a', 'stable').action).toBe('off');
    expect(actionFor(config('monitor', { a: 'block' }, true), 'a', 'stable').action).toBe('flag');
  });
});

describe('allow list', () => {
  const skipsOf = compileAllow([
    { path: '/health' },
    { path: '/api/**', rules: ['x'] },
    { ip: '10.0.0.0/8', path: '/admin/*', rules: ['y'] },
  ]);
  const allow = (url: string, ip: ReturnType<typeof parseIp>) =>
    skipsOf(normalizeRequest({ method: 'GET', url }), ip);

  it('skips every rule or listed rules', () => {
    expect(allow('/health', null)).toBe('all');
    expect([...(allow('/api/a', null) as Set<string>)]).toEqual(['x']);
    expect([...(allow('/admin/a', parseIp('10.1.1.1')) as Set<string>)]).toEqual(['y']);
    expect([...(allow('/admin/a', parseIp('11.1.1.1')) as Set<string>)]).toEqual([]);
    expect([...(allow('/admin/a', null) as Set<string>)]).toEqual([]);
  });
});

describe('evaluateRules', () => {
  const req = normalizeRequest({ method: 'GET', url: '/' });
  const base = { config: config('block'), skips: new Set<string>(), overBudget: () => false };

  it('runs the rules of one phase and stops at a block', () => {
    const rules = [
      rule('p', 'preview'),
      rule('b', 'stable', 'body'),
      rule('s', 'stable'),
      rule('after', 'stable'),
    ];
    const result = evaluateRules(rules, 'request', req, base);
    expect(result.findings.map((f) => `${f.ruleId}:${f.action}`)).toEqual(['p:flag', 's:block']);
  });

  it('skips rules that are allowed or off, and survives a throwing rule', () => {
    const boom: Rule = {
      ...rule('boom', 'stable'),
      check: () => {
        throw new Error('bad');
      },
    };
    const rules = [
      boom,
      rule('skipped', 'stable'),
      rule('off', 'stable'),
      rule('miss', 'stable', 'request', false),
    ];
    const result = evaluateRules(rules, 'request', req, {
      ...base,
      config: config('block', { off: 'off' }),
      skips: new Set(['skipped']),
    });
    expect(result.findings).toEqual([]);
    expect(result.errors).toEqual(['boom: bad']);
  });

  it('stops when the budget is spent', () => {
    const result = evaluateRules([rule('a', 'stable')], 'request', req, {
      ...base,
      overBudget: () => true,
    });
    expect(result).toMatchObject({ findings: [], timedOut: true });
  });

  it('caches decoded variants per request', () => {
    let seen: readonly string[] = [];
    const probe: Rule = {
      ...rule('v', 'preview'),
      check: (_r, ctx) => {
        seen = ctx.variants('%3C');
        return ctx.variants('%3C') === seen ? null : { reason: 'x' };
      },
    };
    expect(evaluateRules([probe], 'request', req, base).findings).toEqual([]);
    expect(seen).toEqual(['%3C', '<']);
  });
});

describe('checkRule', () => {
  it('validates ids, levels, phases and checks', () => {
    expect(checkRule(rule('sqli.sink', 'stable'))).toBeUndefined();
    expect(checkRule(rule('cve.2025-55182', 'stable'))).toBeUndefined();
    expect(checkRule(rule('Bad Id', 'stable'))).toMatch(/lowercase/);
    expect(checkRule({ ...rule('a', 'stable'), level: 'beta' as never })).toMatch(/level/);
    expect(checkRule({ ...rule('a', 'stable'), phase: 'late' as never })).toMatch(/phase/);
    expect(checkRule({ ...rule('a', 'stable'), check: undefined as never })).toMatch(/check/);
  });
});
