import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import Koa3 from 'koa';
import Koa2 from 'koa2';
import { guard, type Middleware } from '../../src/index.ts';

export const ATTACK = "x' OR '1'='1";

// Koa 2 is typed with the Koa 3 types: the app below uses only what both
// majors share.
export const versions: Record<string, typeof Koa3> = {
  'koa 2': Koa2 as unknown as typeof Koa3,
  'koa 3': Koa3,
};

export interface Running {
  url: string;
  /** Queries that reached the database. */
  ran: string[];
  /** Errors Koa reported (its `error` event). */
  crashes: unknown[];
  close(): Promise<void>;
}

export interface Recorder {
  events: SecurityEvent[];
  errors: unknown[];
  sinks: [{ name: string; write: (event: SecurityEvent) => void }];
  onError: (error: unknown) => void;
}

/** Collects events and errors from an installation made by a test file. */
export function recorder(): Recorder {
  const events: SecurityEvent[] = [];
  const errors: unknown[] = [];
  return {
    events,
    errors,
    sinks: [{ name: 'test', write: (event) => void events.push(event) }],
    onError: (error) => void errors.push(error),
  };
}

async function readJson(req: NodeJS.ReadableStream): Promise<{ name?: unknown }> {
  let raw = '';
  for await (const chunk of req) raw += String(chunk);
  return raw ? JSON.parse(raw) : {};
}

/**
 * An app with one unsafe query reached from the query string and from a JSON
 * body, pengesa mounted first. The database is real, so a query that runs
 * returns rows.
 */
export async function startApp(Make: typeof Koa3, middleware: Middleware): Promise<Running> {
  const ran: string[] = [];
  const crashes: unknown[] = [];
  const db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
  const app = new Make();
  app.silent = true;
  app.on('error', (error) => crashes.push(error));
  app.use(middleware as unknown as Koa3.Middleware);
  app.use(async (ctx) => {
    const name = ctx.method === 'POST' ? (await readJson(ctx.req)).name : ctx.query.name;
    const sql = `SELECT name FROM users WHERE name = '${String(name ?? '')}'`;
    const rows = db.prepare(sql).all();
    ran.push(sql);
    ctx.body = rows;
  });
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    ran,
    crashes,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** The event of the SQL sink. */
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
