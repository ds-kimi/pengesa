import { copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RouteRecord } from '@pengesa/node/internal';
import { statusFileFor } from '@pengesa/node/internal';
import { describe, expect, it, vi } from 'vitest';
import { routesPanel } from '../src/dashboard/view/running/routes.ts';
import { cli, json, project } from './support/project.ts';

const ROUTES: RouteRecord[] = [
  {
    method: 'GET',
    path: '/health',
    hits: 9,
    statuses: { '2xx': 9 },
    sinks: [],
    params: [],
    body: {},
  },
  {
    method: 'POST',
    path: '/users/:id',
    hits: 2,
    statuses: { '2xx': 1, '4xx': 1 },
    sinks: ['pg'],
    params: ['q'],
    body: { name: 'string', '<b>': 'number' },
  },
];

function withStatus(routes: RouteRecord[] | undefined) {
  const root = project({ 'package.json': json({ name: 'app' }) });
  const file = join(root, 'status.json');
  const status = { schema: 1, pid: process.pid, hooks: [], requests: { seen: 0, forwarded: 0 } };
  writeFileSync(file, JSON.stringify({ ...status, routes }));
  return { root, file };
}

describe('pengesa routes', () => {
  it('prints routes reaching a sink first, with input names and types', async () => {
    const { root, file } = withStatus(ROUTES);
    const { code, stdout } = await cli(root, 'routes', '--status', file);
    expect(code).toBe(0);
    expect(stdout.indexOf('POST /users/:id')).toBeLessThan(stdout.indexOf('GET /health'));
    expect(stdout).toContain('sinks:  pg');
    expect(stdout).toContain('query:  q');
    expect(stdout).toContain('body:   name: string');
  });

  it('prints query shapes and hosts with --shapes only', async () => {
    const seen = {
      shapes: ['select * from users where id = ?', 'select ?'],
      hosts: ['api.stripe.com:443', '(chosen by the request)'],
      moreShapes: true,
    };
    const { root, file } = withStatus([{ ...(ROUTES[1] as RouteRecord), ...seen }]);
    const plain = await cli(root, 'routes', '--status', file);
    expect(plain.stdout).not.toContain('select');
    const { stdout } = await cli(root, 'routes', '--status', file, '--shapes');
    expect(stdout).toContain('  runs:   select * from users where id = ?\n          select ?\n');
    expect(stdout).toContain('queries not listed');
    expect(stdout).toContain('hosts:  api.stripe.com:443, (chosen by the request)');
  });

  it('takes an empty PENGESA_STATUS_FILE for none, as the app does', async () => {
    const { root, file } = withStatus(ROUTES);
    vi.stubEnv('PENGESA_STATUS_FILE', '');
    copyFileSync(file, statusFileFor(root));
    const { code, stdout } = await cli(root, 'routes');
    vi.unstubAllEnvs();
    rmSync(statusFileFor(root));
    expect(code).toBe(0);
    expect(stdout).toContain('GET /health');
  });

  it('prints JSON with --json', async () => {
    const { root, file } = withStatus(ROUTES);
    const { stdout } = await cli(root, 'routes', '--status', file, '--json');
    expect((JSON.parse(stdout) as RouteRecord[])[0]?.path).toBe('/users/:id');
  });

  it('says when nothing was served, and fails without a status file', async () => {
    const { root, file } = withStatus(undefined);
    expect((await cli(root, 'routes', '--status', file)).stdout).toContain('No routes served yet');
    const missing = await cli(root, 'routes', '--status', join(root, 'none.json'));
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain('No status file');
  });
});

describe('dashboard routes panel', () => {
  it('renders routes escaped, sink routes first, and says when there are none', () => {
    const out = routesPanel(ROUTES).html;
    expect(out).toContain('<h2>Routes</h2>');
    expect(out.indexOf('/users/:id')).toBeLessThan(out.indexOf('/health'));
    expect(out).toContain('&lt;b&gt;: number');
    expect(out).not.toContain('<b>');
    expect(out).toContain('<td class="num">9</td>');
    expect(routesPanel([]).html).toContain('No routes served yet');
  });
});
