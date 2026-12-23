import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { Hono as Hono4 } from 'hono4';
import { bodyLimit as bodyLimit4 } from 'hono4/body-limit';
import { expect, it } from 'vitest';
import { pengesa, pengesaErrors, safeFetch } from '../src/edge/index.ts';

const versions = {
  'hono 4': [Hono4 as unknown as typeof Hono, bodyLimit4 as unknown as typeof bodyLimit],
  'hono 5': [Hono, bodyLimit],
} as const;

/** A body sent in chunks: `bodyLimit` reads it and puts a new `Request` in the context. */
function chunked(value: object): Request {
  const init = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: new Blob([JSON.stringify(value)]).stream(),
    duplex: 'half' as const,
  };
  return new Request('http://app.test/preview', init);
}

it.each(Object.entries(versions))('%s: checks after bodyLimit', async (_name, [App, limit]) => {
  const called: string[] = [];
  const app = new App();
  app.use(pengesa({ mode: 'block', rules: { 'ssrf.sink': 'block' } }, { sinks: [] }));
  app.use(limit({ maxSize: 1000 }));
  app.onError(pengesaErrors());
  app.post('/preview', async (c) => {
    const { url } = await c.req.json<{ url: string }>();
    const remote = async (input: unknown) => {
      called.push(String(input));
      return new Response('remote');
    };
    return safeFetch(c, remote)(url);
  });
  const status = async (url: string) => (await app.request(chunked({ url }))).status;
  expect(await status('https://example.org/')).toBe(200);
  expect(await status('http://169.254.169.254/')).toBe(403);
  expect(called).toEqual(['https://example.org/']);
});
