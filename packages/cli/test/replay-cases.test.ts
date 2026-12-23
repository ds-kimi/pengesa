import { describe, expect, it } from 'vitest';
import { cli, installed, json, project } from './support/project.ts';

const sink = {
  kind: 'sql',
  dialect: 'postgres',
  argument: "SELECT * FROM t WHERE name = '' OR 1=1--'",
};
const attack = { id: 'a', request: { url: '/search?q=%27%20OR%201%3D1--' }, sink };

describe('a recorded request', () => {
  const type = { 'content-type': 'application/json' };
  const odd: Record<string, [object, string]> = {
    'a body that is not a text': [{ url: '/', headers: type, body: { q: '1' } }, 'request.body'],
    'headers as a HAR file has them': [
      { url: '/', headers: [{ name: 'x', value: '1' }] },
      'request.headers',
    ],
    'a header that is not a text': [{ url: '/', headers: { a: 5 } }, 'request.headers'],
  };
  for (const [name, [request, word]] of Object.entries(odd))
    it(`is refused with ${name}, and not counted as allowed`, async () => {
      const root = project({ 'c.json': json({ request, sink }) });
      const { code, stdout, stderr } = await cli(root, 'replay', 'c.json');
      expect(code).toBe(1);
      expect(stdout).toBe('');
      expect(stderr).toContain(`c.json[0]: ${word}`);
    });

  it('is read with null for what it did not have, and after a byte order mark', async () => {
    const request = { ...attack.request, headers: null, body: null };
    const root = project({ 'c.json': `\ufeff${json({ ...attack, request })}` });
    const { stdout } = await cli(root, 'replay', 'c.json');
    expect(stdout).toMatch(/Reported only[^\n]*\(1\)/);
  });
});

describe('a call of Prisma', () => {
  const where = { email: { contains: '' } };
  const argument = { where, model: 'User', models: { User: { email: 'String' } } };
  const request = {
    method: 'POST',
    url: '/login',
    headers: { 'content-type': 'application/json' },
    body: json(where),
  };

  it('gets the verdict of the hook', async () => {
    const prisma = { request, sink: { kind: 'prisma', argument } };
    const config = "exports.config = { rules: { 'nosqli.sink': 'block' } };";
    const root = project({ 'c.json': json(prisma), 'p.cjs': config });
    const { stdout, stderr } = await cli(root, 'replay', 'c.json', '--config', 'p.cjs', '--json');
    expect(stderr).toBe('');
    expect(JSON.parse(stdout)).toMatchObject({ sink: 'block', sinkRule: 'nosqli.sink' });
  });

  it('is not a crash when its argument is not one', async () => {
    for (const odd of ['x', 5, {}, { where }, { where, model: 'X', models: {} }]) {
      const broken = { request, sink: { kind: 'prisma', argument: odd } };
      const root = project({ 'c.json': json(broken) });
      const { stderr } = await cli(root, 'replay', 'c.json');
      expect([odd, stderr]).toEqual([odd, expect.not.stringContaining('TypeError')]);
    }
  });
});

describe('the reason of a verdict', () => {
  it('is that of the layer named beside it', async () => {
    const request = { url: '/.env?q=%27%20OR%201%3D1--' };
    const root = project({ 'c.json': json({ ...attack, request }) });
    const { stdout } = await cli(root, 'replay', 'c.json', '--json');
    const verdict = JSON.parse(stdout);
    expect(verdict).toMatchObject({ requestRule: 'probe.dotenv', sinkRule: 'sqli.sink' });
    expect(verdict.reason).not.toContain('SQL');
  });
});

describe('the config of a replay', () => {
  const rules = "{ rules: { 'sqli.sink': 'block' } }";

  it('is found in what a CommonJS file exports by name', async () => {
    const root = project({ 'c.json': json(attack), 'p.cjs': `exports.config = ${rules};\n` });
    const { stdout } = await cli(root, 'replay', 'c.json', '--config', 'p.cjs');
    expect(stdout).toContain('Would be blocked (1)');
  });

  it('is never replaced by the defaults without a word', async () => {
    const root = project({ 'c.json': json(attack), 'p.json': '[]', 'n.json': 'null' });
    for (const file of ['p.json', 'n.json'])
      expect((await cli(root, 'replay', 'c.json', '--config', file)).stderr).toContain(
        'holds no pengesa config',
      );
  });

  it('has the rules of Next.js only in an app that declares it', async () => {
    const files = { 'c.json': json(attack), ...installed('next', '16.0.0') };
    const express = project({ ...files, 'package.json': json({ dependencies: { express: '5' } }) });
    const next = project({ ...files, 'package.json': json({ dependencies: { next: '16' } }) });
    expect((await cli(express, 'replay', 'c.json')).stdout).not.toContain('rules for next');
    expect((await cli(next, 'replay', 'c.json')).stdout).toContain('rules for next 16.0.0');
  });
});
