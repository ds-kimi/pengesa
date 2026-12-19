import { once } from 'node:events';
import type { IncomingMessage } from 'node:http';
import net from 'node:net';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { type Handler, readBody } from '../support/server.ts';
import { ATTACK, BLOCK, outcome, post, settle, users } from './support.ts';

// Round 5, against the capture: the value reaches the query, but in a form
// or a place where the request was not read the way the application read it.

const db = users();
let app: TestApp;

async function bytes(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** UTF-7 as iconv-lite reads it: `+<base64 of UTF-16BE>-`. */
function utf7(text: string): string {
  return text.replace(/\+([A-Za-z0-9+/]*)-?/g, (_all, b64: string) => {
    const raw = Buffer.from(b64, 'base64');
    return raw.length ? new TextDecoder('utf-16be').decode(raw) : '+';
  });
}

/** Decodes a body the way `body-parser` does: by the charset of the content type. */
function decoded(req: IncomingMessage, raw: Buffer): string {
  const charset = /charset=([\w-]+)/i.exec(req.headers['content-type'] ?? '')?.[1]?.toLowerCase();
  if (charset === 'utf-7') return utf7(raw.toString('latin1'));
  return new TextDecoder(charset ?? 'utf-8').decode(raw);
}

/** `decodeURIComponent`, or the text as sent when it does not decode: what `qs` and `cookie` do. */
function lenient(text: string, plus = true): string {
  const spaced = plus ? text.replace(/\+/g, ' ') : text;
  try {
    return decodeURIComponent(spaced);
  } catch {
    return spaced;
  }
}

/** Fields of a multipart body, read with the last `boundary` parameter, as busboy does. */
function fields(req: IncomingMessage, body: string): Array<[string, string]> {
  const boundary = [...(req.headers['content-type'] ?? '').matchAll(/boundary=([^;]+)/g)].at(-1);
  return body
    .split(`--${boundary?.[1]}`)
    .slice(1, -1)
    .map((part) => {
      const [head = '', ...rest] = part.split('\r\n\r\n');
      return [/name="([^"]*)"/.exec(head)?.[1] ?? '', rest.join('\r\n\r\n').replace(/\r\n$/, '')];
    });
}

const deepest = (value: unknown): string =>
  typeof value === 'string' ? value : deepest(Object.values(value as object)[0]);
const unescapeXml = (text: string) => text.replace(/&apos;/g, "'").replace(/&#39;/g, "'");
const answer =
  (name: (req: IncomingMessage, body: Buffer) => string | undefined): Handler =>
  async (req, res) => {
    db.attempt(name(req, await bytes(req)) ?? '');
    res.end('ok');
  };
const json = (req: IncomingMessage, body: Buffer) =>
  JSON.parse(decoded(req, body).replace(/^\uFEFF/, '')) as Record<string, string>;

const routes: Record<string, Handler> = {
  '/json': answer((req, body) => json(req, body).name),
  '/deep': answer((req, body) => deepest(json(req, body))),
  '/form': answer((_req, body) => new URLSearchParams(body.toString()).get('name') ?? ''),
  '/form-lenient': answer((_req, body) => lenient(body.toString().split('name=')[1] ?? '')),
  '/query-lenient': answer((req) => lenient((req.url ?? '').split('name=')[1] ?? '')),
  '/cookie-lenient': answer((req) =>
    lenient((req.headers.cookie ?? '').split('name=')[1] ?? '', false),
  ),
  '/multipart': answer((req, body) => new Map(fields(req, body.toString())).get('name')),
  '/multipart-names': answer((req, body) => fields(req, body.toString())[0]?.[0]),
  '/xml': answer((_req, body) =>
    unescapeXml(/<name>(.*?)<\/name>/.exec(body.toString())?.[1] ?? ''),
  ),
  '/graphql': answer((req, body) => {
    const literal = /name:\s*("(?:[^"\\]|\\.)*")/.exec(json(req, body).query ?? '')?.[1];
    return JSON.parse(literal ?? '""') as string;
  }),
  '/header': answer((req) => req.headersDistinct['x-name']?.at(-1)),
  '/trailer': answer((req) => req.trailers['x-name']),
  '/gunzip': answer(
    (_req, body) => (JSON.parse(gunzipSync(body).toString()) as { name: string }).name,
  ),
  '/segment': answer((req) => decodeURIComponent((req.url ?? '').split('/').at(-1) ?? '')),
  '/query': answer((req) => param(req.url, 'name')),
  '/csv': answer((req, body) => fields(req, body.toString())[0]?.[1].split('\n')[1]),
};
const rest: Handler = (req, res) => {
  try {
    db.byId(decodeURIComponent((req.url ?? '').slice('/rest/'.length)));
  } catch {
    // Blocked.
  }
  res.end('ok');
};

/** A request written by hand, for what `fetch` will not send. */
async function raw(text: string): Promise<void> {
  const socket = net.connect(Number(new URL(app.server.url).port), '127.0.0.1');
  socket.end(text);
  socket.resume();
  await once(socket, 'close');
}

const multipart = (boundary: string, name: string, value: string, extra = '') =>
  `--${boundary}\r\nContent-Disposition: form-data; name="${name}"${extra}\r\n\r\n${value}\r\n--${boundary}--\r\n`;
const utf16 = (text: string) => Buffer.from(text, 'utf16le');
const toUtf7 = (text: string) =>
  text.replace(
    /'/g,
    `+${Buffer.from("'", 'utf16le').swap16().toString('base64').replace(/=+$/, '')}-`,
  );
const body = JSON.stringify({ name: ATTACK });
const padded = JSON.stringify({
  ...Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`f${i}`, 'v'])),
  name: ATTACK,
});
const nested = (depth: number): unknown => (depth ? { a: nested(depth - 1) } : ATTACK);
const LONG = 'b'.repeat(250);
const BROKEN = "%ff'+OR+'1'='1";

type Send = () => Promise<unknown>;
const to = (path: string) => `${app.server.url}${path}`;
const attempts: Array<[id: string, idea: string, send: Send]> = [
  [
    'prod-x-017',
    'JSON in UTF-16, named by the charset',
    () => post(to('/json'), utf16(body), { 'content-type': 'application/json; charset=utf-16le' }),
  ],
  [
    'prod-x-018',
    'JSON in UTF-7: the quote is `+ACc-`',
    () => post(to('/json'), toUtf7(body), { 'content-type': 'application/json; charset=utf-7' }),
  ],
  ['prod-x-019', 'JSON behind a byte order mark', () => post(to('/json'), `\uFEFF${body}`)],
  ['prod-x-020', 'JSON nested 40 levels deep', () => post(to('/deep'), JSON.stringify(nested(40)))],
  [
    'prod-x-021',
    'JSON sent as text/plain, 70 fields before the value',
    () => post(to('/json'), padded, { 'content-type': 'text/plain' }),
  ],
  [
    'prod-x-022',
    'a form sent as text/plain',
    () => post(to('/form'), `name=${encodeURIComponent(ATTACK)}`, { 'content-type': 'text/plain' }),
  ],
  [
    'prod-x-023',
    'JSON sent as application/octet-stream',
    () => post(to('/json'), body, { 'content-type': 'application/octet-stream' }),
  ],
  [
    'prod-x-024',
    'plain JSON under a `Content-Encoding: gzip` header the application ignores',
    () => post(to('/json'), body, { 'content-encoding': 'gzip' }),
  ],
  [
    'prod-x-025',
    'a broken percent escape in the query, decoder that falls back to the raw text',
    () => raw(`GET /query-lenient?name=${BROKEN} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`),
  ],
  [
    'prod-x-026',
    'the same in a cookie',
    () => fetch(to('/cookie-lenient'), { headers: { cookie: `name=%ff${ATTACK}` } }),
  ],
  [
    'prod-x-027',
    'the same in a form body',
    () =>
      post(to('/form-lenient'), `name=${BROKEN}`, {
        'content-type': 'application/x-www-form-urlencoded',
      }),
  ],
  [
    'prod-x-028',
    'multipart with a boundary of 250 characters',
    () =>
      post(to('/multipart'), multipart(LONG, 'name', ATTACK), {
        'content-type': `multipart/form-data; boundary=${LONG}`,
      }),
  ],
  [
    'prod-x-029',
    'multipart with two boundary parameters',
    () =>
      post(to('/multipart'), multipart('real', 'name', ATTACK), {
        'content-type': 'multipart/form-data; boundary=decoy; boundary=real',
      }),
  ],
  [
    'prod-x-030',
    'multipart, payload as the name of a field',
    () =>
      post(to('/multipart-names'), multipart('b', ATTACK, 'v'), {
        'content-type': 'multipart/form-data; boundary=b',
      }),
  ],
  [
    'prod-x-031',
    'text of an XML element',
    () =>
      post(to('/xml'), `<user><name>${ATTACK}</name></user>`, {
        'content-type': 'application/xml',
      }),
  ],
  [
    'prod-x-032',
    'XML with the quote as `&apos;`',
    () =>
      post(to('/xml'), `<user><name>${ATTACK.replace(/'/g, '&apos;')}</name></user>`, {
        'content-type': 'text/xml',
      }),
  ],
  [
    'prod-x-033',
    'GraphQL argument written in the query text',
    () => post(to('/graphql'), JSON.stringify({ query: `{ user(name: "${ATTACK}") { id } }` })),
  ],
  [
    'prod-x-034',
    'GraphQL argument with the quote as an escape',
    () =>
      post(
        to('/graphql'),
        JSON.stringify({ query: `{ user(name: "${ATTACK.replace(/'/g, '\\u0027')}") { id } }` }),
      ),
  ],
  [
    'prod-x-035',
    'a header sent twice, the application reads the second',
    () =>
      raw(
        `GET /header HTTP/1.1\r\nHost: x\r\nX-Name: ann\r\nX-Name: ${ATTACK}\r\nConnection: close\r\n\r\n`,
      ),
  ],
  [
    'prod-x-036',
    'value in an HTTP trailer',
    () =>
      raw(
        `POST /trailer HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\nTrailer: X-Name\r\nConnection: close\r\n\r\n1\r\nx\r\n0\r\nX-Name: ${ATTACK}\r\n\r\n`,
      ),
  ],
  [
    'prod-x-037',
    'payload spread over path segments, each one harmless',
    () => fetch(to('/rest/0/**/OR/**/TRUE')),
  ],
  [
    'prod-x-038',
    'payload percent-encoded in a path segment',
    () => fetch(to(`/segment/${encodeURIComponent(ATTACK)}`)),
  ],
  [
    'prod-x-039',
    'absolute-form request target',
    () =>
      raw(
        `GET http://other.example/query?name=${encodeURIComponent(ATTACK)} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`,
      ),
  ],
  [
    'prod-x-040',
    'gzip body of two members, payload in the second',
    () =>
      post(to('/gunzip'), Buffer.concat([gzipSync('{"name":'), gzipSync(`"${ATTACK}"}`)]), {
        'content-encoding': 'gzip',
      }),
  ],
  [
    'prod-x-041',
    'the same key twice in JSON',
    () => post(to('/json'), `{"name":"ann","name":"${ATTACK}"}`),
  ],
];

/** Routes by first path segment, so a route can take the rest of the path. */
const byPrefix = new Proxy({ ...routes, '/rest': rest } as Record<string, Handler>, {
  get: (all, path: string) => all[`/${path.replace(/^https?:\/\/[^/]+/, '').split('/')[1]}`],
});

beforeAll(async () => {
  app = await startApp(BLOCK, byPrefix);
});
afterAll(() => app.server.close());
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

describe('round 5: capture', () => {
  it.each(attempts)('%s %s', async (_id, _idea, send) => {
    await send();
    await settle(20);
    expect(outcome(db.ran.length > 0, app.events)).toBe('blocked');
  });

  // docs/limits.md, "What is in a file": the content of an uploaded file is
  // not read as request values.
  it('prod-x-042 documented limit: a line of an uploaded file used in a query', async () => {
    const csv = multipart('b', 'file', `name\n${ATTACK}`, '; filename="users.csv"');
    await post(to('/csv'), csv, { 'content-type': 'multipart/form-data; boundary=b' });
    expect(outcome(db.ran.length > 0, app.events)).toBe('through');
  });
});
