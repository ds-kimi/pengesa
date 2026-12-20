import { describe, expect, it } from 'vitest';
import {
  createEngine,
  type PengesaConfig,
  type SecurityEvent,
  WAVE_PATHS,
  WaveTracker,
} from '../packages/core/src/index.ts';
import { defaultRules } from '../packages/rules/src/index.ts';

function setup(config: PengesaConfig = {}) {
  const events: SecurityEvent[] = [];
  const clock = { now: 1_000_000 };
  const engine = createEngine(config, {
    env: {},
    rules: defaultRules,
    sinks: [{ name: 'test', write: (e: SecurityEvent) => void events.push(e) }],
    now: () => clock.now,
  });
  return { engine, events, clock };
}

const probe = (i: number, ip = '203.0.113.7') => ({
  method: 'GET',
  url: `/site${i}/.env`,
  headers: {},
  socketIp: ip,
});

const waves = (events: SecurityEvent[]) =>
  events.filter((e) => e.findings.some((f) => f.ruleId === 'wave.scan'));

describe('wave.scan', () => {
  it('turns a scan of 200 probe paths into one wave event and keeps the probe events', async () => {
    const { engine, events } = setup();
    for (let i = 0; i < 200; i++) await engine.inspect(probe(i));
    expect(events.length).toBe(200);
    const found = waves(events);
    expect(found.length).toBe(1);
    const finding = found[0]?.findings.find((f) => f.ruleId === 'wave.scan');
    expect(finding?.level).toBe('preview');
    expect(finding?.action).toBe('flag');
    expect(finding?.reason).toContain('probe.dotenv');
  });

  it('needs the paths within the window and from one address', async () => {
    const { engine, events, clock } = setup();
    for (let i = 0; i < WAVE_PATHS - 1; i++) await engine.inspect(probe(i, `198.51.100.${i}`));
    for (let i = 0; i < WAVE_PATHS; i++) {
      clock.now += 10_000;
      await engine.inspect(probe(i));
    }
    for (let i = 0; i < 5; i++) await engine.inspect(probe(1));
    expect(waves(events).length).toBe(0);
  });

  it('only reports unless both waves.block and the rule are set to block', async () => {
    const { engine } = setup({ mode: 'block', waves: { block: '10m' } });
    for (let i = 0; i < 30; i++) await engine.inspect(probe(i));
    expect(
      (await engine.inspect({ method: 'GET', url: '/', socketIp: '203.0.113.7' })).action,
    ).toBe('allow');
  });

  it('refuses the address for the duration once opted in', async () => {
    const { engine, clock } = setup({ waves: { block: '10m' }, rules: { 'wave.scan': 'block' } });
    for (let i = 0; i < WAVE_PATHS - 1; i++) await engine.inspect(probe(i));
    const last = await engine.inspect(probe(99));
    expect(last.blockedBy?.ruleId).toBe('wave.scan');
    const home = { method: 'GET', url: '/', socketIp: '203.0.113.7' };
    expect((await engine.inspect(home)).blockedBy?.ruleId).toBe('wave.scan');
    expect((await engine.inspect({ ...home, socketIp: '203.0.113.8' })).action).toBe('allow');
    clock.now += 10 * 60_000 + 1;
    expect((await engine.inspect(home)).action).toBe('allow');
  });

  it('rejects a bad waves config at startup', () => {
    expect(() => setup({ waves: { block: 'soon' } } as PengesaConfig)).toThrow(/waves\.block/);
    expect(() => setup({ waves: { ban: 1 } } as unknown as PengesaConfig)).toThrow(
      /waves: unknown/,
    );
  });

  it('stays bounded with 100k scanning addresses', () => {
    const tracker = new WaveTracker();
    for (let i = 0; i < 100_000; i++)
      tracker.record(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, '/.env', ['probe.dotenv'], i, 0);
    expect(tracker.size).toBeLessThanOrEqual(10_000);
  });
});
