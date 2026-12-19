import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { stdoutSink, webhookSink } from '@pengesa/core';
import { fileSink, install } from '@pengesa/node';
import { rulesFor } from '@pengesa/rules';
import { afterAll, describe, expect, it } from 'vitest';
import { newSecret, startDashboard } from '../../src/dashboard/start.ts';
import { call, until } from '../support/events.ts';
import { project } from '../support/project.ts';

// The whole path a user sets up: an app with pengesa installed writes events
// to a file and posts them to the ingest port; the dashboard shows both.

const servers: Server[] = [];
afterAll(() => {
  for (const server of servers) server.close();
});

describe('events from a running app', () => {
  it('reach the dashboard through the file sink and the ingest port', async () => {
    const root = project({});
    const file = join(root, '.pengesa', 'events.jsonl');
    const secret = newSecret();
    const dashboard = await startDashboard({ files: [file], port: 0, secret });
    const lines: string[] = [];
    install(
      { mode: 'block', rules: { 'probe.dotenv': 'block' } },
      {
        root,
        log: false,
        status: false,
        rules: rulesFor({}),
        sinks: [
          stdoutSink((l) => lines.push(l)),
          fileSink({ path: file, flushMs: 50 }),
          webhookSink({ url: `${dashboard.url}/ingest`, secret, flushMs: 50 }),
        ],
      },
    );
    const app = createServer((_req, res) => res.end('ok'));
    servers.push(app);
    await new Promise<void>((done) => app.listen(0, '127.0.0.1', done));
    const address = app.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const res = await fetch(`http://127.0.0.1:${port}/.env`);
    expect(res.status).toBe(403);
    await until(() => dashboard.store.all().length === 2);
    const page = await call(dashboard.url);
    expect(page.body).toContain('probe.dotenv');
    expect(page.body).toContain('blocked');
    expect(lines).toHaveLength(1);
    await dashboard.close();
  });
});
