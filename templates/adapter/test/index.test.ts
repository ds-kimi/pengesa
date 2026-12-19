import type { SecurityEvent } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';

const ORIGIN = 'http://localhost';
const app = async () => new Response('ok');

function capture() {
  const events: SecurityEvent[] = [];
  return {
    events,
    sinks: [{ name: 'test', write: (event: SecurityEvent) => void events.push(event) }],
  };
}

// Probe rules are previews: block mode alone only flags them.
const BLOCK = { mode: 'block' as const, rules: { 'probe.dotenv': 'block' as const } };

describe('example adapter', () => {
  it('answers 403 to an attack and does not run the app', async () => {
    const { events, sinks } = capture();
    let ran = false;
    const res = await pengesa(BLOCK, { sinks })(new Request(`${ORIGIN}/.env`), async () => {
      ran = true;
      return app();
    });
    expect(res.status).toBe(403);
    expect(ran).toBe(false);
    expect(events[0]).toMatchObject({ type: 'block' });
  });

  it('passes a normal request to the app', async () => {
    const { events, sinks } = capture();
    const res = await pengesa(BLOCK, { sinks })(new Request(`${ORIGIN}/users?name=ann`), app);
    expect(await res.text()).toBe('ok');
    expect(events).toEqual([]);
  });

  it('only reports in monitor mode', async () => {
    const { events, sinks } = capture();
    const res = await pengesa({}, { sinks })(new Request(`${ORIGIN}/.env`), app);
    expect(res.status).toBe(200);
    expect(events[0]).toMatchObject({ type: 'flag' });
  });
});
