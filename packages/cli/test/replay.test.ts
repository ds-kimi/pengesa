import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from './support/project.ts';

const attack = {
  id: 'login-sqli',
  label: 'attack',
  request: { method: 'GET', url: '/search?q=%27%20OR%201%3D1--' },
  sink: { kind: 'sql', dialect: 'postgres', argument: "SELECT * FROM t WHERE name = '' OR 1=1--'" },
};
const benign = {
  id: 'name-with-quote',
  label: 'benign',
  request: { url: '/search?q=O%27Brien' },
  sink: { kind: 'sql', dialect: 'postgres', argument: "SELECT * FROM t WHERE name = 'O''Brien'" },
};

describe('pengesa replay', () => {
  it('reports a preview sink rule as reported only in block mode', async () => {
    const root = project({ 'package.json': '{}', 'cases.json': json([attack, benign]) });
    const { code, stdout } = await cli(root, 'replay', 'cases.json');
    expect(code).toBe(0);
    expect(stdout).toContain('Replayed 2 requests in mode block, config from defaults');
    expect(stdout).toMatch(/Reported only[^\n]*\(1\):\n {2}login-sqli/);
    expect(stdout).not.toContain('Would be blocked');
  });

  it('blocks once the config sets the rule to block, and honours the allow list', async () => {
    const config = { rules: { 'sqli.sink': 'block' }, allow: [{ path: '/admin/*' }] };
    const allowed = { ...attack, id: 'admin', request: { url: '/admin/x?q=%27%20OR%201%3D1--' } };
    const root = project({
      'package.json': '{}',
      'pengesa.json': json(config),
      'cases.jsonl': [attack, allowed, benign].map((c) => JSON.stringify(c)).join('\n'),
    });
    const { stdout } = await cli(root, 'replay', 'cases.jsonl', '--config', 'pengesa.json');
    expect(stdout).toMatch(/Would be blocked \(1\):\n {2}login-sqli {2}sink sqli\.sink/);
    expect(stdout).toContain('Allowed untouched: 2');
  });

  it('judges code and tenant calls by their rules, as the hooks do', async () => {
    const request = { url: '/?q=process.exit()' };
    const tenant = { kind: 'tenant', argument: 'SELECT * FROM o', tenant: 'a', column: 'org' };
    const root = project({
      'package.json': '{}',
      'c.json': json([
        { id: 'c', request, sink: { kind: 'code', argument: 'process.exit()' } },
        { id: 't', request: { url: '/' }, sink: tenant },
      ]),
      'p.json': json({ rules: { 'code.sink': 'block', 'tenant.sink': 'block' } }),
    });
    const { stdout } = await cli(root, 'replay', 'c.json', '--config', 'p.json');
    expect(stdout).toMatch(
      /Would be blocked \(2\):\n {2}c {2}sink code\.sink.*\n {2}t {2}sink tenant/,
    );
    expect(stdout).not.toContain('no hook');
  });

  it('exits 1 when a case labelled benign would be blocked', async () => {
    const shell = {
      id: 'b',
      label: 'benign',
      request: { url: '/x?f=a;b' },
      sink: { kind: 'shell', argument: 'ls a;b' },
    };
    const root = project({
      'package.json': '{}',
      'c.json': json([shell]),
      'p.mjs': "export default { rules: { 'shell.sink': 'block' } };\n",
    });
    const { code, stdout } = await cli(root, 'replay', 'c.json', '--config', 'p.mjs', '--json');
    expect(JSON.parse(stdout.trim())).toMatchObject({ case: 'b', sink: 'block', overall: 'block' });
    expect(code).toBe(1);
  });

  it('says which requests it could not judge, and which setting has no effect', async () => {
    const root = project({
      'package.json': '{}',
      'c.json': json([attack, { ...attack, sink: undefined }]),
      'p.json': json({ rules: { 'sqli.snk': 'block' } }),
      'bad.json': json([{ ...attack, sink: { shell: 'ls' } }]),
    });
    const { stdout, stderr } = await cli(root, 'replay', 'c.json', '--config', 'p.json');
    expect(stdout).toContain('Not checked: 1 of 2 have no "sink"');
    expect(stderr).toContain('warning: rules["sqli.snk"]');
    const bad = await cli(root, 'replay', 'bad.json');
    expect(bad.code).toBe(1);
    expect(bad.stderr).toContain('bad.json[0]: sink is the call the app makes');
  });

  it('reads a folder in the corpus layout', async () => {
    const root = project({
      'package.json': '{}',
      'corpus/attacks/sqli.json': json([attack]),
      'corpus/benign/sqli.json': json([benign]),
    });
    const { stdout } = await cli(root, 'replay', join(root, 'corpus'), '--mode', 'monitor');
    expect(stdout).toContain('Replayed 2 requests in mode monitor');
  });

  it('names the file and index of a bad case', async () => {
    const root = project({ 'package.json': '{}', 'bad.json': json([{ request: {} }]) });
    const { code, stderr } = await cli(root, 'replay', 'bad.json');
    expect(code).toBe(1);
    expect(stderr).toContain('bad.json[0]: a case needs request.url');
  });

  it('prints its usage without a path', async () => {
    const { code, stdout } = await cli(project({}), 'replay');
    expect(code).toBe(1);
    expect(stdout).toContain('Usage: pengesa replay');
  });
});
