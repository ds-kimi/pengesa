import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEngine, type PengesaConfig } from '../packages/core/src/index.ts';
import { AGENT_GROUPS, defaultRules, uaDeny } from '../packages/rules/src/index.ts';

const groups = ['group:ai-crawlers', 'group:seo-crawlers'];

function engine(config: PengesaConfig, rules = defaultRules) {
  return createEngine({ mode: 'block', ...config }, { env: {}, rules, sinks: [] });
}

const from = (agent: string, url = '/') => ({
  method: 'GET',
  url,
  headers: { 'user-agent': agent },
});

const browsers: string[] = (
  JSON.parse(
    readFileSync(join(import.meta.dirname, '../corpus/benign/probe.json'), 'utf8'),
  ) as Array<{ request: { headers?: Record<string, string> } }>
)
  .map((c) => c.request.headers?.['user-agent'])
  .filter((ua): ua is string => ua?.startsWith('Mozilla/5.0') === true);

describe('ua.deny', () => {
  it('ships stable and refuses every bot of its groups', async () => {
    expect(uaDeny.level).toBe('stable');
    const denied = engine({ deny: { userAgents: groups } });
    for (const token of Object.values(AGENT_GROUPS).flat()) {
      const agent = `Mozilla/5.0 (compatible; ${token}/1.0; +https://example.com/bot)`;
      expect((await denied.inspect(from(agent))).blockedBy?.ruleId, token).toBe('ua.deny');
    }
  });

  it('lets every real browser of the benign corpus through', async () => {
    expect(browsers.length).toBeGreaterThanOrEqual(30);
    const denied = engine({ deny: { userAgents: groups } });
    for (const agent of browsers)
      expect((await denied.inspect(from(agent))).action, agent).toBe('allow');
  });

  it('matches plain entries as case-insensitive substrings', async () => {
    const denied = engine({ deny: { userAgents: ['badclient'] } });
    expect((await denied.inspect(from('BadClient/2.1'))).blockedBy?.ruleId).toBe('ua.deny');
    expect((await denied.inspect(from('GoodClient/2.1'))).action).toBe('allow');
  });

  it('never refuses robots.txt or /.well-known/', async () => {
    const denied = engine({ deny: { userAgents: ['group:ai-crawlers'] } });
    for (const url of ['/robots.txt', '/.well-known/security.txt', '/.well-known'])
      expect((await denied.inspect(from('GPTBot/1.2', url))).action, url).toBe('allow');
    expect((await denied.inspect(from('GPTBot/1.2', '/robots.txt.bak'))).action).toBe('block');
  });

  it('stops at startup on an unknown group, a bad entry or a missing rule', () => {
    const start =
      (config: PengesaConfig, rules = defaultRules) =>
      () =>
        engine(config, rules);
    expect(start({ deny: { userAgents: ['group:llms'] } })).toThrow(
      /deny.userAgents\[0\] names an unknown group "group:llms"/,
    );
    expect(start({ deny: { userAgents: ['group:toString'] } })).toThrow(/unknown group/);
    expect(start({ deny: { userAgents: [''] } })).toThrow(/deny.userAgents must be a list/);
    expect(start({ deny: { userAgents: ['x'] } }, [])).toThrow(/ua.deny is not loaded/);
  });

  it('does nothing without a list', async () => {
    expect((await engine({}).inspect(from('GPTBot/1.2'))).action).toBe('allow');
  });
});
