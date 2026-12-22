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

describe('pengesa/fetch outbound.allow', () => {
  async function listed(config: PengesaConfig) {
    const { events, sinks } = capture();
    const guard = pengesa(config, { sinks });
    const request = new Request(`${ORIGIN}/page`, { headers: { host: 'app.example' } });
    await guard.inspect(request);
    const remote = recorder();
    return { events, remote, call: guard.fetch(request, remote.fetch) };
  }

  it('refuses a host missing from the list in block mode, lets a listed one through', async () => {
    const config = {
      mode: 'block' as const,
      outbound: { allow: ['*.stripe.com', 'api.example:8443'] },
    };
    const { events, remote, call } = await listed(config);
    await call('https://api.stripe.com/v1/charges');
    await call('https://api.example:8443/x');
    const error = await call('https://api.example/x').catch((e: unknown) => e);
    expect(isBlockedError(error)).toBe(true);
    expect(remote.calls).toEqual([
      'https://api.stripe.com/v1/charges',
      'https://api.example:8443/x',
    ]);
    expect(events.at(-1)?.findings[0]).toMatchObject({ ruleId: 'outbound.deny', action: 'block' });
  });

  it('only reports in monitor mode, and checks nothing when not set', async () => {
    const monitored = await listed({ outbound: { allow: [] } });
    await monitored.call('https://other.example/');
    expect(monitored.remote.calls).toEqual(['https://other.example/']);
    expect(monitored.events.at(-1)).toMatchObject({
      type: 'flag',
      findings: [{ ruleId: 'outbound.deny' }],
    });
    const open = await listed({ mode: 'block' });
    await open.call('https://other.example/');
    expect(open.events).toEqual([]);
  });
});

describe('pengesa/fetch outbound check, however the request and the call are written', () => {
  const steeredBy = (host: string) =>
    new Request(`${ORIGIN}/preview?url=${encodeURIComponent(METADATA)}`, { headers: { host } });

  it.each(['app:99999', '[', 'a b', '%zz', ''])('holds with the Host header "%s"', async (host) => {
    const guard = pengesa(BLOCK, { sinks: [] });
    const remote = recorder();
    const call = guard.fetch(steeredBy(host), remote.fetch)(METADATA);
    expect(isBlockedError(await call.catch((e: unknown) => e))).toBe(true);
    expect(remote.calls).toEqual([]);
  });

  it('reads the address of a Request of another class', async () => {
    const guard = pengesa(BLOCK, { sinks: [] });
    const call = guard.fetch(steeredBy('app.example'), recorder().fetch);
    const error = await call({ url: METADATA } as Request).catch((e: unknown) => e);
    expect(isBlockedError(error)).toBe(true);
  });

  it('says so when the application read the body first', async () => {
    const errors: unknown[] = [];
    const guard = pengesa(BLOCK, { sinks: [], onError: (e) => void errors.push(e) });
    const request = new Request(ORIGIN, { method: 'POST', body: METADATA });
    await request.text();
    await guard.fetch(request, recorder().fetch)(METADATA);
    expect(errors).toHaveLength(1);
  });

  it('leaves what is no address to fetch, without a report', async () => {
    const errors: unknown[] = [];
    const guard = pengesa(BLOCK, { sinks: [], onError: (e) => void errors.push(e) });
    const remote = recorder();
    await guard.fetch(steeredBy('app.example'), remote.fetch)('/relative');
    expect(remote.calls).toEqual(['/relative']);
    expect(errors).toEqual([]);
  });
});
