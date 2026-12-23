import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { APIS } from './ordinary/apis.ts';
import { ordinaryApp } from './ordinary/app.ts';
import { ORDINARY } from './ordinary/requests.ts';
import { recorder } from './support/app.ts';

// Requests of a normal day, to an app that handles its input well, with every
// rule the guide names set to block.

const SINKS = ['sqli', 'nosqli', 'shell', 'path', 'ssrf', 'code'];
const rules = Object.fromEntries(SINKS.map((id) => [`${id}.sink`, 'block' as const]));
const record = recorder();
const guard = pengesa(
  { mode: 'block', rules, trustProxy: 2, timeBudgetMs: 10_000 },
  { log: false, sinks: record.sinks, onError: record.onError },
);

describe('ordinary traffic', () => {
  let server: Server;
  beforeAll(async () => {
    server = await new Promise((done) => {
      const listening = ordinaryApp(guard).listen(0, '127.0.0.1', () => done(listening));
    });
  });
  afterAll(() => new Promise((done) => server.close(done)));
  beforeEach(() => {
    record.events.length = 0;
  });

  it.each([...ORDINARY, ...APIS].map((request) => [request.name, request] as const))(
    '%s: served, and nothing is reported',
    async (name, { path, method = 'GET', headers = {}, body = null }) => {
      const { port } = server.address() as AddressInfo;
      const answer = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body });
      expect(answer.status).toBe(200);
      const ids = record.events.flatMap(({ findings }) => findings.map(({ ruleId }) => ruleId));
      // More values than are kept: the page on limits says that this is reported.
      expect(ids).toEqual(name.includes('10,000 rows') ? ['input.untracked'] : []);
      expect(record.errors).toEqual([]);
    },
    20_000,
  );
});
