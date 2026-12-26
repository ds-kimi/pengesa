import { describe, expect, it } from 'vitest';
import { createEngine, missingDetectors, type PengesaConfig, resolveConfig } from '../src/index.ts';

const warningsOf = (config: PengesaConfig) => createEngine(config, { env: {} }).config.warnings;

describe('settings that protect nothing', () => {
  it('names a rule id that no rule has, and the one that was meant', () => {
    const [text, ...more] = warningsOf({ rules: { 'sqli.sink': 'block', 'shel.sink': 'block' } });
    expect(text).toBe(
      `rules["shel.sink"] is set to 'block', but no rule has that id. Did you mean "shell.sink"?`,
    );
    expect(more).toEqual([]);
    expect(warningsOf({ allow: [{ path: '/a', rules: ['sqli.sinks'] }] })[0]).toContain(
      'allow[0] skips "sqli.sinks", but no rule has that id. Did you mean "sqli.sink"?',
    );
    expect(warningsOf({ rules: { 'completely-else': 'off' } })[0]).not.toContain('Did you mean');
  });

  it('is quiet about rules that are not loaded here, rules of the app and detectors', () => {
    const own = {
      ...{ id: 'house.rule', level: 'preview' as const, phase: 'request' as const },
      ...{ description: 'x', check: () => null },
    };
    const config: PengesaConfig = {
      rules: {
        'cve.2025-29927': 'block',
        'probe.vcs': 'off',
        'house.rule': 'block',
        'app.x': 'block',
      },
    };
    expect(createEngine(config, { env: {}, rules: [own] }).config.warnings).toEqual([]);
  });

  it('names a detector that is switched on and was not passed', () => {
    const rules = { 'app.owner': 'block', 'app.gone': 'off' } as const;
    expect(missingDetectors({ rules }, [])[0]).toContain('does not run. Pass it in `detectors`');
    expect(missingDetectors({ rules }, [{ id: 'app.owners' }])[0]).toContain('mean "app.owners"');
    expect(missingDetectors({ rules }, [{ id: 'app.owner' }])).toEqual([]);
  });

  it('says that an allow entry for every path turns pengesa off', () => {
    expect(warningsOf({ allow: [{ path: '/**' }] })[0]).toContain('pengesa checks nothing');
    const everywhere = [{ rules: ['sqli.sink'] }];
    expect(warningsOf({ rules: { 'sqli.sink': 'block' }, allow: everywhere })[0]).toContain(
      'it never blocks',
    );
    // Reported nowhere either, but nobody was promised a block.
    expect(warningsOf({ allow: everywhere })).toEqual([]);
    expect(warningsOf({ allow: [{ path: '/health' }] })).toEqual([]);
  });

  it('says the same of an entry for every address', () => {
    for (const ip of ['0.0.0.0/0', '::/0'])
      expect(warningsOf({ allow: [{ ip }], trustProxy: 1 })[0]).toContain('checks nothing');
    expect(warningsOf({ allow: [{ ip: '10.0.0.0/8' }], trustProxy: 1 })).toEqual([]);
  });

  it('says that an allow entry names a detector that is not there', () => {
    const allow = [{ path: '/a', rules: ['app.ownr', 'app.off', 'sqli.sink'] }];
    const rules = { 'app.off': 'off' } as const;
    expect(missingDetectors({ rules, allow }, [{ id: 'app.owner' }])).toEqual([
      expect.stringContaining('allow[0] skips "app.ownr", but no detector'),
    ]);
  });

  it('says that a rule refuses nobody while its list is empty', () => {
    const lists: Record<string, PengesaConfig> = {
      'ip.deny': { deny: { ips: ['192.0.2.1'] } },
      'user.deny': { deny: { users: ['eve'] } },
      'ua.deny': { deny: { userAgents: ['bot'] } },
      'ip.restrict': { restrict: [{ path: '/a', ips: ['192.0.2.1'] }], trustProxy: 1 },
    };
    for (const [id, list] of Object.entries(lists)) {
      const rules = { [id]: 'block' as const };
      expect(warningsOf({ rules })).toEqual([expect.stringContaining('nobody is refused')]);
      expect(resolveConfig({ ...list, rules }, {}).warnings).toEqual([]);
    }
  });

  it('says that a rate limit counts nothing, or is over at once', () => {
    const limit = { id: 'login', limit: 5, window: '1m' };
    expect(warningsOf({ rateLimits: [limit] })).toEqual([]);
    expect(warningsOf({ rateLimits: [{ ...limit, methods: [] }] })[0]).toContain('is counted');
    expect(warningsOf({ rateLimits: [{ ...limit, window: 60 }] })[0]).toContain('60 millisec');
    expect(warningsOf({ allow: [{ path: '/a', rules: [] }] })[0]).toContain('skips nothing');
  });

  it('explains settings by rule id given in the second argument', () => {
    const rules = { 'sqli.sink': 'block' } as never;
    expect(() => createEngine({}, { rules })).toThrow(/go in rules of the first argument/);
  });
});
