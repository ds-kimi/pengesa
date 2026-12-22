import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import express5 from 'express';
import express4 from 'express4';
import { guard, type Middleware, pengesaErrors } from '../../src/index.ts';

export const ATTACK = "x' OR '1'='1";

// Express 4 is typed with the Express 5 types: the routes below use only
// what both majors share.
export const versions: Record<string, typeof express5> = {
  'express 4': express4 as unknown as typeof express5,
  'express 5': express5,
};

export interface Running {
  url: string;
  /** Queries that reached the database. */
  ran: string[];
  close(): Promise<void>;
}

/** Collects events and errors from an installation made by a test file. */
export function recorder(): {
  events: SecurityEvent[];
  errors: unknown[];
  sinks: [{ name: string; write: (event: SecurityEvent) => void }];
  onError: (error: unknown) => void;
} {
  const events: SecurityEvent[] = [];
  const errors: unknown[] = [];
  return {
    events,
    errors,
    sinks: [{ name: 'test', write: (event) => void events.push(event) }],
    onError: (error) => errors.push(error),
  };
}

/**
 * An app with one unsafe query reached from the query string and from a
 * JSON body, mounted the way the README says: middleware first, error
 * middleware last. The database is real, so a query that runs returns rows.
 */
export async function startApp(make: typeof express5, middleware: Middleware): Promise<Running> {
  const ran: string[] = [];
  const db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
  const find = (name: string) => {
    const sql = `SELECT name FROM users WHERE name = '${name}'`;
    const rows = db.prepare(sql).all();
    ran.push(sql);
    return rows;
  };
  const app = make();
  app.use(middleware);
  app.use(make.json());
  app.get('/users', (req, res) => void res.json(find(String(req.query.name ?? ''))));
  // The first digits of the id count, as with any `parseInt` on a parameter.
  app.get('/users/:id/names', (req, res) => {
    res.json(find(['ann', 'bob'][Number.parseInt(req.params.id, 10)] ?? ''));
  });
  app.post('/users', async (req, res, next) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    try {
      res.json(find(String((req.body as { name?: unknown }).name ?? '')));
    } catch (error) {
      next(error);
    }
  });
  app.use(pengesaErrors());
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    ran,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * The event of the SQL sink. The request layer may flag the same request
 * first, with a preview rule that only looks at the shape of the value.
 */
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
