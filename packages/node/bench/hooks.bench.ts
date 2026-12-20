import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, test } from 'vitest';
import { guard, install, runWithContext } from '../src/index.ts';
import { createContext } from '../src/internal.ts';

// What a hooked call costs over the same call without the hook, inside a
// request. Both sides do the real work (SQLite compiles the statement, the
// kernel reads the file), so the difference is the hook: finding the
// context, and looking for the request's values in the argument.
// The numbers quoted in docs/benchmarks.md come from this file.

// Taken before the hooks go in: `guard()` and the automatic hook patch the
// class, so every database made afterwards is hooked.
const plainRead = fs.readFileSync;
const plainPrepare = Database.prototype.prepare;
install(
  { mode: 'block', rules: { 'sqli.sink': 'block', 'path.sink': 'block' } },
  { sinks: [], log: false, status: false, hooks: { dispatch: false } },
);

const db = guard(new Database(':memory:'));
db.exec('CREATE TABLE users (id INTEGER, name TEXT, team INTEGER)');
const QUERY = 'SELECT id, name FROM users WHERE name LIKE ? AND team = ? ORDER BY id DESC LIMIT ?';

const file = join(tmpdir(), `pengesa-bench-${process.pid}.txt`);
fs.writeFileSync(file, 'x'.repeat(256));

/** A request as dispatch sees it: a query, the headers of a browser, a cookie. */
function request(url: string): IncomingMessage {
  const headers = {
    host: 'shop.test',
    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Chrome/140.0 Safari/537.36',
    accept: 'text/html,application/xhtml+xml',
    referer: 'https://shop.test/products?ref=home',
    cookie: 'session=c2Vzc2lvbi1pZC0xMjM0NTY3ODkw; theme=dark',
  };
  const socket = { remoteAddress: '203.0.113.7', localAddress: '10.0.0.2', localPort: 3000 };
  return { method: 'GET', url, headers, rawHeaders: [], socket } as unknown as IncomingMessage;
}

const context = createContext(request("/search?q=O'Brien&sort=-createdAt&page=2"));
const withPath = createContext(request('/files?name=reports/2026/summary.txt&page=2'));

// The budgets below are set against a laptop. A shared CI runner measures
// three to six times slower (docs/benchmarks.md), so CI holds them at three
// times their value: a change that doubles a cost still fails there.
const RUNNER = process.env.CI ? 3 : 1;

// An ORM sends dozens of queries per page; each may cost this much more.
const QUERY_BUDGET_MS = 0.005 * RUNNER;
const READ_BUDGET_MS = 0.005 * RUNNER;
// Paid once per request, by the first call that has to look at its values.
const FIRST_CALL_BUDGET_MS = 0.1 * RUNNER;

describe('sink layer, hooked calls inside a request', () => {
  test('a query and a file read cost little more than without the hook', async ({ bench }) => {
    const result = await bench.compare(
      bench('query, no hook', () => runWithContext(context, () => plainPrepare.call(db, QUERY))),
      bench('query, hooked', () => runWithContext(context, () => db.prepare(QUERY))),
      bench('file read, no hook', () => runWithContext(withPath, () => plainRead(file))),
      bench('file read, hooked', () => runWithContext(withPath, () => fs.readFileSync(file))),
    );
    const mean = (name: string) => result.get(name).latency.mean;
    expect(mean('query, hooked') - mean('query, no hook')).toBeLessThan(QUERY_BUDGET_MS);
    expect(mean('file read, hooked') - mean('file read, no hook')).toBeLessThan(READ_BUDGET_MS);
  });

  // The values of a request are prepared when a query first needs them: one
  // that holds a value of the request, here quoted as it should be.
  test('the first query of a request that holds one of its values', async ({ bench }) => {
    const url = "/search?q=O'Brien&sort=-createdAt&page=2";
    const quoted = "SELECT id, name FROM users WHERE name = 'O''Brien' ORDER BY id DESC LIMIT 20";
    const result = await bench.compare(
      bench('new request, no hook', () =>
        runWithContext(createContext(request(url)), () => plainPrepare.call(db, quoted)),
      ),
      bench('new request, hooked', () =>
        runWithContext(createContext(request(url)), () => db.prepare(quoted)),
      ),
    );
    const mean = (name: string) => result.get(name).latency.mean;
    expect(mean('new request, hooked') - mean('new request, no hook')).toBeLessThan(
      FIRST_CALL_BUDGET_MS,
    );
    fs.rmSync(file, { force: true });
  });
});
