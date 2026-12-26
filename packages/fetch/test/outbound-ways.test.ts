import { describe, expect, it } from 'vitest';
import { isBlockedError, type PengesaConfig, pengesa } from '../src/index.ts';
import { capture, ORIGIN, recorder } from './support.ts';

const BLOCK = { mode: 'block' as const, rules: { 'ssrf.sink': 'block' as const } };
const METADATA = 'http://169.254.169.254/latest/meta-data/';

const steeredBy = (url: string) =>
  new Request(`${ORIGIN}/preview?url=${encodeURIComponent(url)}`, {
    headers: { host: 'app.example' },
  });
const posted = (body: object) =>
  new Request(`${ORIGIN}/preview`, {
    method: 'POST',
    headers: { host: 'app.example', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function calling(request: Request, config: PengesaConfig = BLOCK) {
  const { events, sinks } = capture();
  const guard = pengesa(config, { sinks });
  await guard.inspect(request);
  const remote = recorder();
  const call = guard.fetch(request, remote.fetch);
  const refused = async (to: string) => isBlockedError(await call(to).catch((e: unknown) => e));
  const ids = () => events.flatMap(({ findings }) => findings.map(({ ruleId }) => ruleId));
  return { events, ids, remote, call, refused };
}

describe('a request with more input than is kept', () => {
  const pad = Array.from({ length: 2_100 }, (_, i) => i);

  it('is compared whole: numbers in front of the address do not hide it', async () => {
    const { events, remote, refused } = await calling(posted({ pad, url: METADATA }));
    expect(await refused(METADATA)).toBe(true);
    expect(remote.calls).toEqual([]);
    expect(events.at(-1)?.findings[0]).toMatchObject({
      ruleId: 'ssrf.sink',
      source: 'body',
      key: 'url',
    });
  });

  it('leaves the calls it did not steer alone', async () => {
    const { ids, refused } = await calling(posted({ pad, url: 'https://example.org/' }));
    expect(await refused('http://10.0.0.5:8080/internal')).toBe(false);
    expect(await refused('https://example.org/')).toBe(false);
    expect(ids()).toEqual([]);
  });

  it('is reported once when its body is past the cap, and refused each time if that blocks', async () => {
    const long = { pad: 'x'.repeat(1_100_000), url: METADATA };
    const reported = await calling(posted(long));
    expect([await reported.refused(METADATA), await reported.refused(METADATA)]).toEqual([
      false,
      false,
    ]);
    expect(reported.ids()).toEqual(['input.untracked']);
    const strict = await calling(posted(long), {
      mode: 'block',
      rules: { 'input.untracked': 'block' },
    });
    expect([await strict.refused(METADATA), await strict.refused(METADATA)]).toEqual([true, true]);
    expect(await strict.refused('https://example.org/')).toBe(false);
    expect(strict.ids()).toEqual(['input.untracked']);
  });
});

describe('an address that is no http: URL', () => {
  // `event.fetch` of SvelteKit takes an address relative to the page.
  it.each(['//169.254.169.254/x', '/\\169.254.169.254/x', '\t//169.254.169.254/x'])(
    'refuses %j, which a fetcher that takes relative addresses follows',
    async (url) => {
      const { remote, refused } = await calling(steeredBy(url));
      expect(await refused(url)).toBe(true);
      expect(remote.calls).toEqual([]);
    },
  );

  // With a base of the same scheme these are paths; `fetch` has no base.
  it.each(['https:10.0.0.5/x', 'https:/10.0.0.5/x', 'http:10.0.0.5/x'])(
    'reads %j as fetch does, for the rule and for the list of hosts',
    async (url) => {
      const steered = await calling(steeredBy(url));
      expect(await steered.refused(url)).toBe(true);
      const config = { mode: 'block' as const, outbound: { allow: ['api.example'] } };
      const listed = await calling(steeredBy('x'), config);
      expect(await listed.refused(url)).toBe(true);
      expect([...steered.remote.calls, ...listed.remote.calls]).toEqual([]);
    },
  );

  it('leaves a path on the site alone, with a list of hosts too', async () => {
    const config = { mode: 'block' as const, outbound: { allow: ['api.example'] } };
    const { ids, refused } = await calling(steeredBy('/api/data'), config);
    expect(await refused('/api/data')).toBe(false);
    expect(await refused('//api.example/x')).toBe(false);
    expect(await refused('//other.example/x')).toBe(true);
    expect(ids()).toEqual(['outbound.deny']);
  });

  it.each([
    ['file:///etc/passwd', 'file:///etc/passwd'],
    ['fi\tle:/etc/passwd', 'fi\tle:/etc/passwd'],
    ['file:///etc/', 'file:///etc/passwd'],
  ])('refuses the file that %j names, which Bun and Deno open', async (sent, opened) => {
    const { ids, refused } = await calling(steeredBy(sent));
    expect(await refused(opened)).toBe(true);
    expect(ids()).toContain('ssrf.sink');
  });

  it('lets the application open a file of its own', async () => {
    const { ids, refused } = await calling(steeredBy('https://example.org/'));
    expect(await refused('file:///app/template.html')).toBe(false);
    expect(ids()).toEqual([]);
  });
});

it('sends what the arguments were when the call was made', async () => {
  const guard = pengesa(BLOCK, { sinks: [] });
  const sent: unknown[] = [];
  const remote = async (input: string | URL | Request, init?: RequestInit) => {
    sent.push([String(input), init?.body]);
    return new Response('ok');
  };
  const request = steeredBy('x');
  await guard.inspect(request);
  const call = guard.fetch(request, remote);
  const url = new URL('https://api.example/x');
  const init: RequestInit = { method: 'POST' };
  await Promise.all(
    ['1', '2'].map((page) => {
      url.searchParams.set('page', page);
      init.body = page;
      return call(url, init);
    }),
  );
  expect(sent).toEqual([
    ['https://api.example/x?page=1', '1'],
    ['https://api.example/x?page=2', '2'],
  ]);
});

describe('mode off', () => {
  it('neither waits for the body nor looks at a call', async () => {
    const never = new ReadableStream({ pull: () => new Promise<never>(() => {}) });
    const init = { method: 'POST', body: never, duplex: 'half' };
    const request = new Request(ORIGIN, init as RequestInit);
    const guard = pengesa({ mode: 'off' }, { sinks: [] });
    expect(await guard.check(request)).toBeUndefined();
    const { fetch } = recorder();
    expect(guard.fetch(request, fetch)).toBe(fetch);
  });
});
