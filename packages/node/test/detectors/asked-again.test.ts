import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Detector, defineDetector, ownedBy, sharedState, VERSION } from '@pengesa/core';
import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';
import { guard, setTenant, setUser, withoutTenant } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { readBody } from '../support/server.ts';

// The same call twice in one request, with something learned in between: the
// answer of the first is not one for the second.

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-again-'));
const file = join(root, 'bob.txt');
fs.writeFileSync(file, 'bob');
const db = guard(new Database(':memory:'));
db.exec('CREATE TABLE invoices (owner TEXT)');
const query = "SELECT * FROM invoices WHERE owner = 'ann'";

let app: TestApp;
afterEach(async () => {
  await app.server.close();
  sharedState(VERSION).slots.clear();
});

/**
 * What `run` came to, under `detectors` that all block. The body is there
 * before `run`, or with `late` once it made its first call. A refusal closes the
 * connection, so a body sent after one can reset it before the answer is read.
 */
async function serve(
  detectors: Detector[],
  run: (attempt: (call: () => unknown) => void, body: () => Promise<unknown>) => Promise<void>,
  late = false,
) {
  const got: string[] = [];
  const attempt = (call: () => unknown) => {
    try {
      call();
      got.push('ran');
    } catch {
      got.push('refused');
    }
  };
  const rules = Object.fromEntries(detectors.map(({ id }) => [id, 'block' as const]));
  app = await startApp(
    { mode: 'block', rules },
    {
      '/': async (req, res) => {
        if (!late) await readBody(req);
        await run(attempt, () => readBody(req));
        res.end();
      },
    },
    { detectors },
  );
  const client = http.request(app.server.url, { method: 'POST' });
  const answered = once(client, 'response');
  client.flushHeaders();
  if (late) await expect.poll(() => got.length).toBeGreaterThan(0);
  client.end('{"private":true}');
  const [res] = (await answered) as [http.IncomingMessage];
  res.resume();
  await once(res, 'end');
  return got;
}

/** Refuses the file when `wrong` says so. */
const files = (wrong: (input: Parameters<Detector<'file'>['check']>[0]) => boolean) =>
  defineDetector({
    id: 'app.files',
    on: 'file',
    why: 'the file of somebody else',
    check: (input) =>
      input.call.path === file && wrong(input) ? { reason: 'not theirs' } : undefined,
  });
const read = () => fs.readFileSync(file);

it('a file read before `setUser` is looked at again after it', async () => {
  const detector = files(({ user }) => user !== undefined && user !== 'bob');
  const got = await serve([detector], async (attempt) => {
    attempt(read);
    await setUser({ id: 'ann' });
    attempt(read);
    attempt(read);
  });
  expect(got).toEqual(['ran', 'refused', 'refused']);
  expect(app.events).toHaveLength(1);
});

it('and before the body was there', async () => {
  const detector = files(
    ({ request }) => (request?.body as { private?: boolean } | undefined)?.private === true,
  );
  const run = async (attempt: (call: () => unknown) => void, body: () => Promise<unknown>) => {
    attempt(read);
    await body();
    attempt(read);
  };
  const got = await serve([detector], run, true);
  expect(got).toEqual(['ran', 'refused']);
});

it('and inside `withoutTenant`', async () => {
  const detector = files(({ tenant }) => tenant === undefined);
  const got = await serve([detector], async (attempt) => {
    setTenant('acme');
    attempt(read);
    withoutTenant(() => attempt(read));
  });
  expect(got).toEqual(['ran', 'refused']);
});

it('a query of one user is not one of the next', async () => {
  const detector = ownedBy({ id: 'app.owner', table: 'invoices', column: 'owner' });
  const got = await serve([detector], async (attempt) => {
    await setUser({ id: 'ann' });
    attempt(() => db.prepare(query).all());
    await setUser({ id: 'bob' });
    attempt(() => db.prepare(query).all());
  });
  expect(got).toEqual(['ran', 'refused']);
});
