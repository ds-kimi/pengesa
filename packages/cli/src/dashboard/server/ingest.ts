import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseEvents } from '../../events/read/parse.ts';
import { sameSecret } from './guard.ts';
import type { EventStore } from './store.ts';

/** Largest body accepted on the ingest port; a batch of 50 events is far below it. */
const MAX_BODY = 1024 * 1024;

function readBody(req: IncomingMessage): Promise<string | undefined> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Read to its end and thrown away: a connection cut here would leave the
      // sender with a reset where the answer says what is wrong.
      if (size > MAX_BODY) chunks.length = 0;
      else chunks.push(chunk);
    });
    req.on('end', () => done(size > MAX_BODY ? undefined : Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

function answer(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/**
 * `POST /ingest`, the target of `webhookSink`. Needs the shared secret as a
 * bearer token; refuses requests from a browser page (they carry `Origin`),
 * so a site the user visits cannot feed the dashboard fake events.
 */
export async function ingest(
  req: IncomingMessage,
  res: ServerResponse,
  store: EventStore,
  secret: string,
): Promise<void> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  if (req.headers.origin !== undefined || !sameSecret(token, secret)) {
    answer(res, 401, { error: 'missing or wrong secret' });
    return;
  }
  const body = await readBody(req);
  if (body === undefined) {
    answer(res, 413, { error: `body over ${MAX_BODY} bytes` });
    return;
  }
  const events = parseEvents(body);
  store.add(events);
  answer(res, 200, { accepted: events.length });
}
