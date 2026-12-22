import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { parseFilter } from '../view/filter.ts';
import { renderMain, renderPage } from '../view/page.ts';
import type { AppStatus } from '../view/running/detectors.ts';
import { isLocalHost, secureHeaders } from './guard.ts';
import { ingest } from './ingest.ts';
import type { EventStore } from './store.ts';

export interface ServerOptions {
  store: EventStore;
  /** Where events come from, for the page header. */
  sources: string;
  /** Ingest is off without a secret. */
  secret: string | undefined;
  /** What the running app says of itself, read from its status file at each render. */
  app?: (() => AppStatus | undefined) | undefined;
}

// Server-sent events: one line per change, no payload. The page fetches the
// re-rendered markup itself, so events never travel as data to the script.
function live(req: IncomingMessage, res: ServerResponse, store: EventStore): void {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
  res.write('retry: 2000\n\n');
  const stop = store.subscribe(() => res.write('data: changed\n\n'));
  req.on('close', stop);
}

function page(url: URL, res: ServerResponse, options: ServerOptions): void {
  const nonce = randomBytes(16).toString('base64');
  secureHeaders(res, nonce);
  const filter = parseFilter(url.searchParams);
  const app = options.app?.();
  const body = url.searchParams.has('fragment')
    ? renderMain(options.store.all(), filter, app).html
    : renderPage(options.store.all(), filter, options.sources, nonce, app);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
}

function route(
  req: IncomingMessage,
  res: ServerResponse,
  options: ServerOptions,
  port: number,
): void {
  if (!isLocalHost(req, port)) {
    res.writeHead(421).end('Use http://127.0.0.1 or http://localhost to open the dashboard.\n');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/ingest' && options.secret) {
    void ingest(req, res, options.store, options.secret).catch(() => res.destroy());
  } else if (req.method === 'GET' && url.pathname === '/live') live(req, res, options.store);
  else if (req.method === 'GET' && url.pathname === '/') page(url, res, options);
  else res.writeHead(404).end();
}

/**
 * Starts the dashboard on the loopback address only: it shows attack
 * payloads and client addresses, and has no login. Port 0 picks a free one.
 */
export function startServer(options: ServerOptions, port: number): Promise<Server> {
  return new Promise((done, fail) => {
    const server = createServer((req, res) => {
      const address = server.address();
      // A throw here would end the command, and any page open in the browser
      // can send a request: an address like `//` is enough to make one.
      try {
        route(req, res, options, typeof address === 'object' && address ? address.port : port);
      } catch {
        if (!res.headersSent) res.writeHead(500);
        res.end('The dashboard cannot answer this request.\n');
      }
    });
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => done(server));
  });
}
