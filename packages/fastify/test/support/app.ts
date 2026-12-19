import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import fastify5 from 'fastify';
import fastify4 from 'fastify4';
import { guard, type PengesaPlugin } from '../../src/index.ts';

export const ATTACK = "x' OR '1'='1";

// Fastify 4 is typed with the Fastify 5 types: the routes below use only
// what both majors share.
export const versions: Record<string, typeof fastify5> = {
  'fastify 4': fastify4 as unknown as typeof fastify5,
  'fastify 5': fastify5,
};

export interface Running {
  url: string;
  /** Queries that reached the database. */
  ran: string[];
  /** What Fastify logged at warn level or above. */
  logged: string[];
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

/** The event of the SQL sink; the request layer may flag the same request first. */
export function sinkEvent(events: readonly SecurityEvent[]): SecurityEvent | undefined {
  return events.find((event) => event.findings.some((f) => f.ruleId === 'sqli.sink'));
}

/**
 * An app with one unsafe query reached from the query string and from a
 * JSON body. The database is real, so a query that runs returns rows.
 */
export async function startApp(make: typeof fastify5, plugin: PengesaPlugin): Promise<Running> {
  const ran: string[] = [];
  const logged: string[] = [];
  const db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
  const find = (name: string) => {
    const sql = `SELECT name FROM users WHERE name = '${name}'`;
    const rows = db.prepare(sql).all();
    ran.push(sql);
    return rows;
  };
  const stream = { write: (line: string) => void logged.push(line) };
  const app = make({ logger: { level: 'warn', stream } });
  await app.register(plugin as never);
  app.get('/users', async (request) => find(String((request.query as { name?: string }).name)));
  app.post('/users', async (request) => find(String((request.body as { name?: string }).name)));
  // A sync handler that answers later: the route wrapper must not turn it
  // into a promise that resolves before the answer is sent.
  app.get('/later', (_request, reply) => {
    setTimeout(() => reply.send({ later: true }), 5);
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { url, ran, logged, close: () => app.close() };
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
