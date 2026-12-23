import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import { Hono as Hono5 } from 'hono';
import { Hono as Hono4 } from 'hono4';
import { guard, type Middleware, pengesaErrors, safeFetch } from '../../src/index.ts';

export const ATTACK = "x' OR '1'='1";

// Hono 4 is typed with the Hono 5 types: the routes below use only what
// both majors share.
export const versions: Record<string, typeof Hono5> = {
  'hono 4': Hono4 as unknown as typeof Hono5,
  'hono 5': Hono5,
};

export interface Running {
  url: string;
  /** Queries that reached the database. */
  ran: string[];
  /** Errors that reached Hono's error handler and were not blocks. */
  crashes: unknown[];
  close(): Promise<void>;
}

/** Collects events and errors from an installation made by a test file. */
export function recorder(): {
  events: SecurityEvent[];
  sinks: [{ name: string; write: (event: SecurityEvent) => void }];
  onError: (error: unknown) => void;
} {
  const events: SecurityEvent[] = [];
  return {
    events,
    sinks: [{ name: 'test', write: (event) => void events.push(event) }],
    onError: () => {},
  };
}

/**
 * An app on `@hono/node-server` with one unsafe query reached from the
 * query string and from a JSON body, and one outbound call steered by the
 * query string, mounted the way the README says.
 */
export async function startApp(
  Hono: typeof Hono5,
  middleware: Middleware,
  more?: (app: Hono5, find: (name: string) => unknown[]) => void,
): Promise<Running> {
  const ran: string[] = [];
  const crashes: unknown[] = [];
  const db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
  const find = (name: string): unknown[] => {
    const sql = `SELECT name FROM users WHERE name = '${name}'`;
    const rows = db.prepare(sql).all();
    ran.push(sql);
    return rows;
  };
  const app = new Hono();
  app.use(middleware);
  app.onError(
    pengesaErrors((error) => {
      crashes.push(error);
      return new Response('crash', { status: 500 });
    }),
  );
  app.get('/users', (c) => c.json(find(c.req.query('name') ?? '')));
  app.post('/users', async (c) =>
    c.json(find(String(((await c.req.json()) as { name?: unknown }).name ?? ''))),
  );
  app.get('/preview', async (c) => {
    const res = await safeFetch(c)(c.req.query('url') ?? '');
    return c.text(String(res.status));
  });
  more?.(app, find);
  const server = await new Promise<ReturnType<typeof serve>>((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    ran,
    crashes,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** The event of the SQL sink, past any flag from the request layer. */
export function sinkEvent(events: readonly SecurityEvent[]): SecurityEvent | undefined {
  return events.find((event) => event.findings.some((f) => f.ruleId === 'sqli.sink'));
}

/** Sends `name` in the query string or as JSON. */
export function ask(app: Running, name: string, via: 'query' | 'body'): Promise<Response> {
  if (via === 'query') return fetch(`${app.url}/users?name=${encodeURIComponent(name)}`);
  return fetch(`${app.url}/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
}
