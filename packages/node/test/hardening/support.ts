import type { IncomingMessage } from 'node:http';
import type { PengesaConfig, SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import { guard } from '../../src/index.ts';

/** Block mode with every sink rule blocking; `input.untracked` stays a flag. */
export const BLOCK: PengesaConfig = {
  mode: 'block',
  rules: {
    'sqli.sink': 'block',
    'shell.sink': 'block',
    'path.sink': 'block',
    'ssrf.sink': 'block',
    'nosqli.sink': 'block',
  },
};

export const ATTACK = "x' OR '1'='1";

export interface Users {
  /** Queries that ran. */
  ran: string[];
  /** Runs the unsafe query; throws when it is blocked. */
  find(name: string): unknown[];
  /** The same with the input where a number is expected, without quotes. */
  byId(id: string): unknown[];
  /** `find` for a handler that goes on whatever happens to the query. */
  attempt(name: string): void;
}

/** A real SQLite database behind `guard()`, with one query that inlines its input. */
export function users(): Users {
  const db = guard(new Database(':memory:'));
  db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
  const ran: string[] = [];
  const run = (sql: string) => {
    const rows = db.prepare(sql).all();
    ran.push(sql);
    return rows;
  };
  const find = (name: string) => run(`SELECT name FROM users WHERE name = '${name}'`);
  return {
    ran,
    find,
    byId: (id) => run(`SELECT name FROM users WHERE rowid = ${id}`),
    attempt(name) {
      try {
        find(name);
      } catch {
        // Blocked, or not SQL: either way the handler answers.
      }
    },
  };
}

/** Reads a body with `data` and `end` listeners, the way callback code does. */
export function onBody(req: IncomingMessage, done: (body: Buffer) => void): void {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => done(Buffer.concat(chunks)));
}

/** What became of an attempt: the dangerous call ran, or it did not. */
export type Outcome = 'blocked' | 'flagged' | 'through';

/**
 * `ran` says whether the dangerous call happened. When it did, `flagged`
 * means an event still named the request (`input.untracked`).
 */
export function outcome(ran: boolean, events: readonly SecurityEvent[]): Outcome {
  if (!ran) return 'blocked';
  return events.length ? 'flagged' : 'through';
}

export const settle = (ms = 40): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** POSTs `body` as JSON unless `headers` say otherwise. */
export function post(
  url: string,
  body: string | Uint8Array,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}
