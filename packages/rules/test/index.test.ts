import { checkRule, createEngine, VERSION } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { defaultRules, engineVersion, injectionRules, part, valueRule } from '../src/index.ts';

const inspect = (
  request: Parameters<ReturnType<typeof createEngine>['inspect']>[0],
  mode = 'block',
) =>
  // A long budget: these tests are about what the rules decide, and the
  // ReDoS fuzz running beside them can starve a 57 ms request.
  createEngine(
    { mode: mode as 'block', timeBudgetMs: 60_000 },
    { rules: defaultRules, sinks: [], env: {} },
  ).inspect(request);

describe('rules', () => {
  it('is built against the engine in this repo', () => {
    expect(part).toBe('rules');
    expect(engineVersion).toBe(VERSION);
  });

  it('holds valid rules, each id once per phase', () => {
    for (const rule of defaultRules) expect(checkRule(rule)).toBeUndefined();
    const keys = defaultRules.map((rule) => `${rule.id}/${rule.phase}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(injectionRules.map((rule) => rule.id)).size).toBe(10);
  });

  it('ships every injection rule as preview, so none blocks on its own', async () => {
    expect(injectionRules.every((rule) => rule.level === 'preview')).toBe(true);
    const decision = await inspect({ method: 'GET', url: '/?q=%27%20OR%20%271%27%3D%271' });
    expect(decision.action).toBe('flag');
    expect(decision.findings[0]?.ruleId).toBe('sqli.request');
  });

  it('reports a value once, in the phase that brings it', async () => {
    const request = {
      method: 'POST',
      url: '/?a=%3Cscript%3Ealert(1)%3C/script%3E',
      headers: { 'content-type': 'application/json' },
      body: '{"b":"<script>alert(2)</script>"}',
    };
    const xss = (await inspect(request)).findings.filter((f) => f.ruleId === 'xss.request');
    expect(xss.map((f) => f.source)).toEqual(['query', 'body']);
    const early = await createEngine({}, { rules: defaultRules, sinks: [], env: {} }).inspect(
      request,
      ['request'],
    );
    expect(early.findings.map((f) => f.source)).toEqual(['query']);
  });

  it('sees through the encodings a value arrives in', async () => {
    const decision = await inspect({
      method: 'GET',
      url: '/?q=%253Cscript%253Ealert(1)%253C%252Fscript%253E',
    });
    expect(decision.findings.map((f) => f.ruleId)).toContain('xss.request');
  });

  it('keeps the SSRF rule away from headers', async () => {
    const decision = await inspect({
      method: 'GET',
      url: '/',
      headers: { referer: 'http://localhost:3000/' },
    });
    expect(decision.findings).toEqual([]);
  });
});

describe('valueRule', () => {
  it('passes the field with its name to looksAt', async () => {
    const rules = valueRule({
      id: 'test.name',
      description: 'test',
      looksAt: (value) => (value.key === 'secret' ? 'named secret' : undefined),
      sources: ['query'],
    });
    const engine = createEngine({}, { rules, sinks: [], env: {} });
    expect((await engine.inspect({ method: 'GET', url: '/?secret=1' })).findings).toHaveLength(1);
    expect((await engine.inspect({ method: 'GET', url: '/?other=1' })).findings).toHaveLength(0);
  });
});
