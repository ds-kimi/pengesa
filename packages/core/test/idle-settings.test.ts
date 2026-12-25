import { describe, expect, it } from 'vitest';
import { type PengesaConfig, resolveConfig } from '../src/index.ts';

const warningsOf = (config: PengesaConfig) => resolveConfig(config, {}).warnings;

describe('settings that need another one', () => {
  it('says that tenant.sink has no column to look for', () => {
    const rules = { 'tenant.sink': 'block' } as const;
    expect(warningsOf({ rules })).toEqual([expect.stringContaining('but tenant is not set')]);
    expect(warningsOf({ rules, tenant: { column: 'org' } })).toEqual([]);
    expect(warningsOf({ rules, tenant: { setting: 'app.org' } })).toEqual([]);
  });

  it('says that a rule about a list has no list', () => {
    const deny = (id: string) => ({ rules: { [id]: 'block' as const } });
    expect(warningsOf(deny('shell.deny'))[0]).toContain('commands.allow is not set');
    expect(warningsOf(deny('outbound.deny'))[0]).toContain('outbound.allow is not set');
    expect(warningsOf({ ...deny('shell.deny'), commands: { allow: [] } })).toEqual([]);
    expect(warningsOf({ ...deny('outbound.deny'), outbound: { allow: [] } })).toEqual([]);
  });

  it('says that shell.deny has no list to compare with', () => {
    const rules = { 'shell.deny': 'block' } as const;
    expect(warningsOf({ rules })).toEqual([
      expect.stringContaining('but commands.allow is not set'),
    ]);
    expect(warningsOf({ rules, commands: { allow: [] } })).toEqual([]);
  });

  it('says that a wave is not refused with one of its two settings', () => {
    const rules = { 'wave.scan': 'block' } as const;
    expect(warningsOf({ waves: { block: '1m' } })[0]).toContain('its address is not refused');
    expect(warningsOf({ rules })[0]).toContain('waves.block is not set');
    expect(warningsOf({ rules, waves: { block: '1m' } })).toEqual([]);
  });
});

it('names the mistake when a framework calls pengesa itself', () => {
  class Context {
    req = {};
  }
  expect(() => resolveConfig(new Context() as never)).toThrow(/app\.use\(pengesa\(/);
  expect(() => resolveConfig({ req: {} } as never)).toThrow(/unknown option "req"/);
});
