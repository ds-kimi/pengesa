import { describe, expect, it } from 'vitest';
import { createEngine, missingDetectors, type PengesaConfig } from '../src/index.ts';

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

  it('explains settings by rule id given in the second argument', () => {
    const rules = { 'sqli.sink': 'block' } as never;
    expect(() => createEngine({}, { rules })).toThrow(/go in rules of the first argument/);
  });
});
