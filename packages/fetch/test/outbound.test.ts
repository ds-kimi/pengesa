import { describe, expect, it } from 'vitest';
import { isBlockedError, type PengesaConfig, pengesa } from '../src/index.ts';
import { capture, ORIGIN, recorder } from './support.ts';

const BLOCK = { mode: 'block' as const, rules: { 'ssrf.sink': 'block' as const } };
const METADATA = 'http://169.254.169.254/latest/meta-data/';

async function steered(url: string, config: PengesaConfig = BLOCK) {
  const { events, sinks } = capture();
  const guard = pengesa(config, { sinks });
  const request = new Request(`${ORIGIN}/preview?url=${encodeURIComponent(url)}`, {
    headers: { host: 'app.example' },
  });
  await guard.inspect(request);
  const remote = recorder();
  return { events, remote, call: guard.fetch(request, remote.fetch) };
}

describe('pengesa/fetch outbound check', () => {
  it('refuses a call to the metadata address a request value named', async () => {
    const { events, remote, call } = await steered(METADATA);
    const error = await call(METADATA).catch((e: unknown) => e);
    expect(isBlockedError(error)).toBe(true);
    expect(remote.calls).toEqual([]);
    expect(events.at(-1)?.findings[0]).toMatchObject({ ruleId: 'ssrf.sink', action: 'block' });
  });

  it('refuses a loopback address in any spelling, given as a Request too', async () => {
    const { call } = await steered('http://[::1]:6379/');
    const error = await call(new Request('http://[::1]:6379/')).catch((e: unknown) => e);
    expect(isBlockedError(error)).toBe(true);
  });

  it('reports without refusing in monitor mode', async () => {
    const { events, remote, call } = await steered(METADATA, { mode: 'monitor' as const });
    await call(METADATA);
    expect(remote.calls).toEqual([METADATA]);
    expect(events.at(-1)).toMatchObject({ type: 'flag', findings: [{ ruleId: 'ssrf.sink' }] });
  });

  it('lets through a public host, and a private one no request value named', async () => {
    const { events, remote, call } = await steered('https://api.example.org/x');
    await call('https://api.example.org/x');
    await call('http://10.0.0.5:8080/internal');
    expect(remote.calls).toHaveLength(2);
    expect(events).toEqual([]);
  });

  it('treats a call back to the same origin through the Host header as the app itself', async () => {
    const guard = pengesa(BLOCK, { sinks: [] });
    const request = new Request('http://localhost:8787/page', {
      headers: { host: 'localhost:8787' },
    });
    const remote = recorder();
    await guard.fetch(request, remote.fetch)('http://localhost:8787/api/data');
    expect(remote.calls).toHaveLength(1);
  });

  it('reads a request that was never inspected', async () => {
    const guard = pengesa(BLOCK, { sinks: [] });
    const request = new Request(`${ORIGIN}/p?to=${encodeURIComponent(METADATA)}`);
    const error = await guard
      .fetch(
        request,
        recorder().fetch,
      )(METADATA)
      .catch((e: unknown) => e);
    expect(isBlockedError(error)).toBe(true);
  });
});
