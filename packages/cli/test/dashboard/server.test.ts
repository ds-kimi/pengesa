import { appendFileSync, renameSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isLocalHost } from '../../src/dashboard/server/guard.ts';
import { type Dashboard, startDashboard } from '../../src/dashboard/start.ts';
import { call, line, sample, until } from '../support/events.ts';
import { project } from '../support/project.ts';

const running: Dashboard[] = [];
afterEach(async () => {
  for (const d of running.splice(0)) await d.close();
});

async function open(files: Record<string, string> = {}, secret?: string) {
  const root = project(files);
  const paths = Object.keys(files).map((f) => join(root, f));
  const dashboard = await startDashboard({ files: paths, port: 0, secret });
  running.push(dashboard);
  return { root, dashboard, paths };
}

const XSS = '<script>alert(1)</script>';

describe('dashboard page', () => {
  it('renders events from the file, escaped, under a nonce-only policy', async () => {
    const hostile = sample({
      request: { method: 'GET', path: `/q?x=${XSS}`, userAgent: '"><img src=x onerror=alert(2)>' },
      findings: [{ ...sample().findings[0]!, value: XSS }],
    });
    const { dashboard } = await open({
      'events.jsonl': line(sample()) + line(hostile) + 'not json\n',
    });
    const res = await call(dashboard.url);
    expect(res.status).toBe(200);
    expect(res.body).not.toContain(XSS);
    expect(res.body).not.toContain('<img src=x');
    expect(res.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(String(res.headers['content-security-policy'])).toMatch(
      /script-src 'nonce-[^']+'; style-src/,
    );
    expect(res.body).toContain('would block');
    expect(res.body).toContain(
      'data-copy="{ path: &quot;/search&quot;, rules: [&quot;sqli.sink&quot;] }"',
    );
    expect(dashboard.store.all()).toHaveLength(2);
  });

  it('refuses a Host that is not loopback (DNS rebinding)', async () => {
    const { dashboard } = await open();
    const res = await call(dashboard.url, { headers: { host: 'evil.example' } });
    expect(res.status).toBe(421);
  });

  it('answers on port 80, which a browser leaves out of Host', () => {
    const from = (host: string) => ({ headers: { host } }) as IncomingMessage;
    expect(isLocalHost(from('localhost'), 80)).toBe(true);
    expect(isLocalHost(from('evil.example'), 80)).toBe(false);
    expect(isLocalHost(from('localhost'), 4319)).toBe(false);
  });

  it('goes on after a request it cannot read', async () => {
    const { dashboard } = await open();
    expect((await call(`${dashboard.url}//`)).status).toBe(500);
    expect((await call(dashboard.url)).status).toBe(200);
  });

  it('filters by rule, address and outcome, and serves the main part alone', async () => {
    const other = sample({
      request: { method: 'GET', path: '/.env', ip: '198.51.100.1' },
      findings: [{ ...sample().findings[0]!, ruleId: 'probe.dotenv', wouldBlock: false }],
    });
    const { dashboard } = await open({ 'e.jsonl': line(sample()) + line(other) });
    const byRule = await call(`${dashboard.url}/?rule=probe.dotenv&fragment=1`);
    expect(byRule.body).not.toContain('<html');
    expect(byRule.body).toContain('/.env');
    expect(byRule.body).not.toContain('/search?q=x');
    const byOutcome = await call(`${dashboard.url}/?outcome=would`);
    expect(byOutcome.body).toContain('/search?q=x');
    expect(byOutcome.body).not.toContain('<span class="req"><b>GET</b> /.env');
  });

  it('picks up lines appended to a followed file, across a rotation', async () => {
    const { dashboard, paths } = await open({ 'events.jsonl': '' });
    appendFileSync(paths[0]!, line(sample({ engine: 'late' })));
    await until(() => dashboard.store.all().length === 1, 10_000);
    renameSync(paths[0]!, `${paths[0]}.1`);
    appendFileSync(paths[0]!, line(sample({ engine: 'late' })));
    await until(() => dashboard.store.all().length === 2, 10_000);
  }, 25_000);
});

describe('dashboard ingest', () => {
  it('is off without a secret', async () => {
    const { dashboard } = await open();
    const res = await call(`${dashboard.url}/ingest`, { method: 'POST', body: '{}' });
    expect(res.status).toBe(404);
  });

  it('needs the bearer secret and refuses browser pages', async () => {
    const { dashboard } = await open({}, 'right');
    const post = (headers: Record<string, string>) =>
      call(`${dashboard.url}/ingest`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ schema: 1, events: [sample()] }),
      });
    expect((await post({})).status).toBe(401);
    expect((await post({ authorization: 'Bearer wrong' })).status).toBe(401);
    expect(
      (await post({ authorization: 'Bearer right', origin: 'https://evil.example' })).status,
    ).toBe(401);
    const ok = await post({ authorization: 'Bearer right' });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body)).toEqual({ accepted: 1 });
    expect(dashboard.store.all()).toHaveLength(1);
  });

  it('refuses a body over 1 MiB and skips events of the wrong shape', async () => {
    const { dashboard } = await open({}, 's');
    const headers = { authorization: 'Bearer s' };
    const big = await call(`${dashboard.url}/ingest`, {
      method: 'POST',
      headers,
      body: 'x'.repeat(1024 * 1024 + 1),
    });
    expect(big.status).toBe(413);
    expect(big.body).toContain('body over');
    const odd = await call(`${dashboard.url}/ingest`, {
      method: 'POST',
      headers,
      body: JSON.stringify([{ schema: 99 }, sample()]),
    });
    expect(JSON.parse(odd.body)).toEqual({ accepted: 1 });
  });

  it('tells the open page when events arrive', async () => {
    const { dashboard } = await open({}, 's');
    const res = await fetch(`${dashboard.url}/live`);
    const reader = res.body!.getReader();
    await reader.read();
    await call(`${dashboard.url}/ingest`, {
      method: 'POST',
      headers: { authorization: 'Bearer s' },
      body: line(sample()),
    });
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toContain('data: changed');
    await reader.cancel();
  });
});
